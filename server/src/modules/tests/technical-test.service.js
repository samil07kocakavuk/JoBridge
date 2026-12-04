import crypto from 'node:crypto';
import { pool } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { applicationsRepository } from '../applications/applications.repository.js';
import { jobsRepository } from '../jobs/jobs.repository.js';
import { createNotification } from '../notifications/notifications.service.js';

const MAX_ATTEMPTS = 2;
const TEST_DURATION_MS = 20 * 60 * 1000;
const PASS_SCORE = 60;

function toSqlDate(value) {
  return new Date(value).toISOString().slice(0, 23).replace('T', ' ');
}

function parseJson(value, fallback) {
  if (value == null) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function normalize(value) {
  return String(value ?? '')
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ı/g, 'i')
    .replace(/\s+/g, ' ')
    .trim();
}

async function getApplicationOrThrow(applicationId) {
  const application = await applicationsRepository.findById(applicationId);
  if (!application) {
    throw new AppError('APPLICATION_NOT_FOUND', 'Application not found', 404);
  }
  return application;
}

async function getLatestTest(applicationId, status = null) {
  const where = ['application_id = ?'];
  const values = [applicationId];
  if (status) {
    where.push('status = ?');
    values.push(status);
  }

  const [rows] = await pool.execute(
    `SELECT * FROM technical_tests
     WHERE ${where.join(' AND ')}
     ORDER BY attempt_no DESC
     LIMIT 1`,
    values
  );
  return rows[0] ?? null;
}

async function getAttemptCount(applicationId) {
  const [rows] = await pool.execute(
    'SELECT COUNT(*) AS count FROM technical_tests WHERE application_id = ?',
    [applicationId]
  );
  return Number(rows[0]?.count ?? 0);
}

async function selectQuestionIds(jobId, limit = 10) {
  const [skills] = await pool.execute(
    `SELECT DISTINCT s.name
     FROM job_requirements jr
     JOIN skills s ON s.id = jr.skill_id
     WHERE jr.job_id = ?`,
    [jobId]
  );

  const [questions] = await pool.execute(
    'SELECT id, skill FROM question_bank WHERE active = 1 ORDER BY id ASC'
  );

  const selected = [];
  const used = new Set();

  for (const { name } of skills) {
    const matches = questions.filter((question) => question.skill === name);
    for (const question of matches.slice(0, 2)) {
      if (!used.has(question.id)) {
        used.add(question.id);
        selected.push(question.id);
      }
    }
    if (selected.length >= limit) break;
  }

  for (const question of questions) {
    if (selected.length >= limit) break;
    if (!used.has(question.id)) {
      used.add(question.id);
      selected.push(question.id);
    }
  }

  return selected.slice(0, limit);
}

async function loadQuestions(ids) {
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(', ');
  const [rows] = await pool.execute(
    `SELECT id, skill, kind, prompt, options, correct_option, answer_key, points
     FROM question_bank
     WHERE id IN (${placeholders})`,
    ids
  );
  const byId = new Map(rows.map((row) => [Number(row.id), row]));
  return ids.map((id) => byId.get(Number(id))).filter(Boolean);
}

function publicQuestion(question) {
  return {
    id: Number(question.id),
    skill: question.skill,
    kind: question.kind,
    prompt: question.prompt,
    options: parseJson(question.options, []),
    points: Number(question.points)
  };
}

async function loadTestForCandidate(test) {
  const ids = parseJson(test.question_ids, []).map(Number);
  const questions = await loadQuestions(ids);
  const expiresAt = new Date(test.expires_at);
  const expired = test.status === 'in_progress' && expiresAt.getTime() <= Date.now();

  if (expired) {
    await pool.execute(
      "UPDATE technical_tests SET status = 'expired' WHERE id = ? AND status = 'in_progress'",
      [test.id]
    );
  }

  return {
    state: expired ? 'expired' : test.status === 'submitted' ? 'submitted' : 'in_progress',
    test: {
      id: test.id,
      applicationId: test.application_id,
      attemptNo: Number(test.attempt_no),
      status: expired ? 'expired' : test.status,
      score: test.score == null ? null : Number(test.score),
      passed: test.passed == null ? null : Boolean(test.passed),
      startedAt: test.started_at,
      expiresAt: test.expires_at,
      submittedAt: test.submitted_at
    },
    questions: test.status === 'submitted' ? [] : questions.map(publicQuestion)
  };
}

export async function getTestForCandidate(candidateId, applicationId) {
  const application = await getApplicationOrThrow(applicationId);
  if (application.candidateId !== candidateId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  const test = (await getLatestTest(applicationId, 'in_progress')) ?? (await getLatestTest(applicationId));
  const attempts = await getAttemptCount(applicationId);

  if (!test) {
    return { state: 'not_started', attempts, maxAttempts: MAX_ATTEMPTS };
  }

  return { ...(await loadTestForCandidate(test)), attempts, maxAttempts: MAX_ATTEMPTS };
}

export async function startTest(candidateId, applicationId) {
  const application = await getApplicationOrThrow(applicationId);
  if (application.candidateId !== candidateId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }
  if (['rejected', 'withdrawn'].includes(application.status)) {
    throw new AppError('APPLICATION_CLOSED', 'Bu başvuru için test açılamaz', 400);
  }

  const existing = await getLatestTest(applicationId, 'in_progress');
  if (existing) {
    const loaded = await loadTestForCandidate(existing);
    if (loaded.state === 'in_progress') return loaded;
  }

  const attempts = await getAttemptCount(applicationId);
  if (attempts >= MAX_ATTEMPTS) {
    throw new AppError('TEST_LIMIT', 'Bu başvuru için test deneme hakkı doldu', 409);
  }

  const questionIds = await selectQuestionIds(application.jobId);
  if (questionIds.length < 3) {
    throw new AppError('TEST_BANK_EMPTY', 'Bu ilan için yeterli test sorusu yok', 503);
  }

  const id = crypto.randomUUID();
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + TEST_DURATION_MS);

  await pool.execute(
    `INSERT INTO technical_tests
       (id, application_id, job_id, candidate_id, attempt_no, status, question_ids,
        started_at, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, 'in_progress', ?, ?, ?, ?)`,
    [
      id,
      applicationId,
      application.jobId,
      candidateId,
      attempts + 1,
      JSON.stringify(questionIds),
      toSqlDate(startedAt),
      toSqlDate(expiresAt),
      toSqlDate(startedAt)
    ]
  );

  return loadTestForCandidate({
    id,
    application_id: applicationId,
    attempt_no: attempts + 1,
    status: 'in_progress',
    question_ids: JSON.stringify(questionIds),
    score: null,
    passed: null,
    started_at: startedAt,
    expires_at: expiresAt,
    submitted_at: null
  });
}

function gradeQuestion(question, answer) {
  const points = Number(question.points);
  if (question.kind === 'single') {
    const correct = String(answer ?? '').trim().toUpperCase() === String(question.correct_option ?? '').toUpperCase();
    return { correct, points: correct ? points : 0 };
  }

  const keys = String(question.answer_key ?? '')
    .split('|')
    .map(normalize)
    .filter(Boolean);
  const normalizedAnswer = normalize(answer);
  const correct = keys.length > 0 && keys.some((key) => normalizedAnswer.includes(key));
  return { correct, points: correct ? points : 0 };
}

export async function submitTest(candidateId, applicationId, answers = []) {
  const application = await getApplicationOrThrow(applicationId);
  if (application.candidateId !== candidateId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  const test = await getLatestTest(applicationId, 'in_progress');
  if (!test) {
    throw new AppError('TEST_NOT_FOUND', 'Devam eden test bulunamadı', 404);
  }

  if (new Date(test.expires_at).getTime() < Date.now()) {
    await pool.execute("UPDATE technical_tests SET status = 'expired' WHERE id = ?", [test.id]);
    throw new AppError('TEST_EXPIRED', 'Test süresi doldu', 400);
  }

  const ids = parseJson(test.question_ids, []).map(Number);
  const questions = await loadQuestions(ids);
  const answerMap = new Map(
    (Array.isArray(answers) ? answers : []).map((item) => [Number(item.questionId), String(item.answer ?? '')])
  );

  let awarded = 0;
  let maxScore = 0;
  const graded = questions.map((question) => {
    maxScore += Number(question.points);
    const current = gradeQuestion(question, answerMap.get(Number(question.id)));
    awarded += current.points;
    return {
      question,
      answer: answerMap.get(Number(question.id)) ?? '',
      isCorrect: current.correct,
      points: current.points
    };
  });

  const score = maxScore ? Math.round((awarded / maxScore) * 100) : 0;
  const passed = score >= PASS_SCORE;
  const submittedAt = new Date();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    for (const item of graded) {
      await connection.execute(
        `INSERT INTO test_answers
           (test_id, question_id, answer_text, is_correct, points_awarded, answered_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           answer_text = VALUES(answer_text),
           is_correct = VALUES(is_correct),
           points_awarded = VALUES(points_awarded),
           answered_at = VALUES(answered_at)`,
        [
          test.id,
          item.question.id,
          item.answer,
          item.isCorrect ? 1 : 0,
          item.points,
          toSqlDate(submittedAt)
        ]
      );
    }

    await connection.execute(
      `UPDATE technical_tests
       SET status = 'submitted', score = ?, passed = ?, submitted_at = ?
       WHERE id = ?`,
      [score, passed ? 1 : 0, toSqlDate(submittedAt), test.id]
    );

    await connection.execute(
      `UPDATE applications
       SET technical_score = GREATEST(COALESCE(technical_score, 0), ?),
           technical_verified_at = ?
       WHERE id = ?`,
      [score, toSqlDate(submittedAt), applicationId]
    );

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const job = await jobsRepository.findById(application.jobId);
  if (job?.source === 'internal' && job.employerId) {
    await createNotification({
      userId: job.employerId,
      type: 'technical_test',
      title: 'Teknik test tamamlandı',
      body: `${application.candidateName || 'Aday'} — ${score}/100`,
      link: `/jobs/${job.id}/applicants/${applicationId}`
    });
  }

  return {
    state: 'submitted',
    score,
    passed,
    awarded,
    maxScore,
    attemptNo: Number(test.attempt_no),
    submittedAt: submittedAt.toISOString()
  };
}

export async function getTestResultForEmployer(employerId, applicationId) {
  const application = await getApplicationOrThrow(applicationId);
  const job = await jobsRepository.findById(application.jobId);
  if (!job || job.source !== 'internal' || job.employerId !== employerId) {
    throw new AppError('JOB_FORBIDDEN', 'Bu başvuru üzerinde yetkiniz yok', 403);
  }

  const test = await getLatestTest(applicationId, 'submitted');
  if (!test) return { state: 'not_started' };

  const ids = parseJson(test.question_ids, []).map(Number);
  const questions = await loadQuestions(ids);
  const [answerRows] = await pool.execute(
    'SELECT question_id, answer_text, is_correct, points_awarded FROM test_answers WHERE test_id = ?',
    [test.id]
  );
  const answerMap = new Map(answerRows.map((row) => [Number(row.question_id), row]));

  return {
    state: 'submitted',
    score: Number(test.score ?? 0),
    passed: Boolean(test.passed),
    attemptNo: Number(test.attempt_no),
    startedAt: test.started_at,
    submittedAt: test.submitted_at,
    questions: questions.map((question) => {
      const answer = answerMap.get(Number(question.id));
      return {
        ...publicQuestion(question),
        answer: answer?.answer_text ?? '',
        isCorrect: answer ? Boolean(answer.is_correct) : false,
        pointsAwarded: Number(answer?.points_awarded ?? 0)
      };
    })
  };
}
