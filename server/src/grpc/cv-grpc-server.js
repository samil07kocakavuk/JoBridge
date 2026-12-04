import path from 'node:path';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { cvRepository } from '../modules/cv/cv.repository.js';
import { computeCompleteness } from '../modules/cv/cv.scoring.js';

const here = path.dirname(fileURLToPath(import.meta.url));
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

  return new Promise((resolve, reject) => {
    server.bindAsync(`127.0.0.1:${port}`, grpc.ServerCredentials.createInsecure(), (error) => {
      if (error) return reject(error);
      resolve(server);
    });
  });
}
