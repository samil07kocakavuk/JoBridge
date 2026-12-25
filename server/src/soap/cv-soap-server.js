import express from 'express';
import soap from 'soap';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cvRepository } from '../modules/cv/cv.repository.js';
import { computeCompleteness } from '../modules/cv/cv.scoring.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const wsdlPath = path.join(here, 'cv-service.wsdl');
const wsdlXml = fs.readFileSync(wsdlPath, 'utf8');

function readCvId(args) {
  return args?.cvId
    ?? args?.GetCvSummaryRequest?.cvId
    ?? args?.ValidateCvRequest?.cvId;
}

const service = {
  CvService: {
    CvServicePort: {
      async GetCvSummary(args) {
        const cv = await cvRepository.findById(readCvId(args));

        if (!cv) {
          return {
            found: false,
            id: '',
            title: '',
            headline: '',
            skills: [],
            experienceCount: 0,
            hasPdf: false,
            rawTextLength: 0
          };
        }

        return {
          found: true,
          id: cv.id,
          title: cv.title ?? '',
          headline: cv.headline ?? '',
          skills: cv.skills ?? [],
          experienceCount: cv.experiences?.length ?? 0,
          hasPdf: Boolean(cv.file),
          rawTextLength: cv.rawText?.length ?? 0
        };
      },

      async ValidateCv(args) {
        const cv = await cvRepository.findById(readCvId(args));

        if (!cv) {
          return {
            found: false,
            cvId: '',
            completenessScore: 0,
            hasTitle: false,
            hasSummary: false,
            hasSkills: false,
            hasExperience: false,
            hasPdf: false
          };
        }

        const { score, checks } = computeCompleteness(cv);

        return {
          found: true,
          cvId: cv.id,
          completenessScore: score,
          ...checks
        };
      }
    }
  }
};

export function getWsdlXml() {
  return wsdlXml;
}

export async function startSoapServer(port = 8081) {
  const app = express();
  soap.listen(app, '/cv', service, wsdlXml);

  return new Promise((resolve, reject) => {
    const server = app.listen(port, '127.0.0.1', () => resolve(server));
    server.on('error', reject);
  });
}
