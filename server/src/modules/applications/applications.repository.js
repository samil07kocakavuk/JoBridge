import { config } from '../../config.js';
import { applicationsRepository as memoryRepository } from './applications.repository.memory.js';
import { applicationsRepository as mysqlRepository } from './applications.repository.mysql.js';

export const applicationsRepository =
  config.db.driver === 'memory' ? memoryRepository : mysqlRepository;
