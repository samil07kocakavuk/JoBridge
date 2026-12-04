import { config } from '../../config.js';
import { jobsRepository as memoryRepository } from './jobs.repository.memory.js';
import { jobsRepository as mysqlRepository } from './jobs.repository.mysql.js';

export const jobsRepository =
  config.db.driver === 'memory' ? memoryRepository : mysqlRepository;
