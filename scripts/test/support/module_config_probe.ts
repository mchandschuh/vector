import { resolveConfig } from '../../../src/core/config/resolveConfig.js';

const config = await resolveConfig(process.cwd());
process.stdout.write(`${JSON.stringify({ modules: config.modules })}\n`);