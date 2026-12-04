import { AppError } from '../lib/errors.js';

export function notFound(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found' }
  });
}

export function errorHandler(error, req, res, next) {
  if (error instanceof AppError) {
    return res.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.details
      }
    });
  }

  if (error?.name === 'ZodError') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: error.issues?.[0]?.message || 'Doğrulama hatası',
        details: error.issues
      }
    });
  }

  if (error?.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({
      error: { code: 'FILE_TOO_LARGE', message: 'File exceeds 5 MB limit' }
    });
  }

  if (typeof error?.code === 'string' && error.code.startsWith('LIMIT_')) {
    return res.status(400).json({
      error: { code: 'UPLOAD_ERROR', message: error.message }
    });
  }

  console.error(error);
  return res.status(500).json({
    error: { code: 'INTERNAL', message: 'Internal server error' }
  });
}
