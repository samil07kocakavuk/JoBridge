import { config } from '../../config.js';
import { cvRepository as memoryRepository } from './cv.repository.memory.js';
import { cvRepository as mysqlRepository } from './cv.repository.mysql.js';

export const cvRepository = config.db.driver === 'memory' ? memoryRepository : mysqlRepository;
