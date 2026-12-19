import path from 'node:path';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { cvRepository } from '../modules/cv/cv.repository.js';
import { computeCompleteness } from '../modules/cv/cv.scoring.js';
import { gradeQuestion } from '../modules/tests/technical-test.service.js';

const here = path.dirname(fileURLToPath(import.meta.url));

function questionPoints(questions, id) {
  return Number((questions ?? []).find((item) => Number(item.id) === Number(id))?.points ?? 0);
}
const protoPath = path.join(here, 'cv.proto');

export async function startGrpcServer(port = 50051) {
  const packageDefinition = protoLoader.loadSync(protoPath, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true
  });

  const proto = grpc.loadPackageDefinition(packageDefinition).cv;
  const server = new grpc.Server();

  server.addService(proto.CvAnalysisService.service, {
    AnalyzeCv: async (call, callback) => {
      try {
        const cv = await cvRepository.findById(call.request.cv_id);

        if (!cv) {
          return callback(null, {
            found: false,
            cv_id: call.request.cv_id,
            skills_count: 0,
            experience_count: 0,
            education_count: 0,
            project_count: 0,
            has_pdf: false,
            raw_text_length: 0,
            completeness_score: 0
          });
        }

        const { score } = computeCompleteness(cv);

        return callback(null, {
          found: true,
          cv_id: cv.id,
          skills_count: cv.skills?.length ?? 0,
          experience_count: cv.experiences?.length ?? 0,
          education_count: cv.education?.length ?? 0,
          project_count: cv.projects?.length ?? 0,
          has_pdf: Boolean(cv.file),
          raw_text_length: cv.rawText?.length ?? 0,
          completeness_score: score
        });
      } catch (error) {
        return callback({ code: grpc.status.INTERNAL, message: error.message });
      }
    }
  });

  server.addService(proto.TechnicalTestService.service, {
    EvaluateTest: (call, callback) => {
      try {
        const answers = new Map(
          (call.request.answers ?? []).map((item) => [Number(item.question_id), String(item.answer ?? '')])
        );
        const shortGrades = new Map(
          (call.request.short_grades ?? []).map((item) => [
            Number(item.question_id),
            { points: Number(item.points ?? 0), correct: Boolean(item.correct) }
          ])
        );
        const graded = (call.request.questions ?? []).map((question) => {
          const id = Number(question.id);
          const override = shortGrades.get(id);
          const result = override ?? gradeQuestion(
            {
              kind: question.kind,
              correct_option: question.correct_option,
              answer_key: question.answer_key,
              points: Number(question.points ?? 0)
            },
            answers.get(id)
          );
          return { question_id: id, correct: Boolean(result.correct), points: Number(result.points ?? 0) };
        });
        const maxScore = graded.reduce((sum, item) => sum + Number(questionPoints(call.request.questions, item.question_id)), 0);
        const awarded = graded.reduce((sum, item) => sum + item.points, 0);
        const score = maxScore ? Math.round((awarded / maxScore) * 100) : 0;
        callback(null, {
          awarded,
          max_score: maxScore,
          score,
          passed: score >= 60,
          graded
        });
      } catch (error) {
        callback({ code: grpc.status.INTERNAL, message: error.message });
      }
    }
  });

  return new Promise((resolve, reject) => {
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (error) => {
      if (error) return reject(error);
      resolve(server);
    });
  });
}
