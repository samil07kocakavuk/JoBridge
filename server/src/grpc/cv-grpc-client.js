import path from 'node:path';
import { fileURLToPath } from 'node:url';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import { config } from '../config.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const protoPath = path.join(here, 'cv.proto');

let client;
let testClient;

export function getGrpcClient() {
  if (client) return client;

  const packageDefinition = protoLoader.loadSync(protoPath, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true
  });

  const proto = grpc.loadPackageDefinition(packageDefinition).cv;
  client = new proto.CvAnalysisService(config.grpc.url, grpc.credentials.createInsecure());
  return client;
}

export function getTestGrpcClient() {
  if (testClient) return testClient;
  const packageDefinition = protoLoader.loadSync(protoPath, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true
  });
  const proto = grpc.loadPackageDefinition(packageDefinition).cv;
  testClient = new proto.TechnicalTestService(config.grpc.url, grpc.credentials.createInsecure());
  return testClient;
}

export function evaluateTechnicalTestGrpc(payload) {
  return new Promise((resolve, reject) => {
    getTestGrpcClient().EvaluateTest(payload, (error, response) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
}

export function analyzeCvGrpc(cvId) {
  return new Promise((resolve, reject) => {
    getGrpcClient().AnalyzeCv({ cv_id: cvId }, (error, response) => {
      if (error) reject(error);
      else resolve(response);
    });
  });
}
