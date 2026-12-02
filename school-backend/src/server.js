import app from './app.js'; import { env } from './config/env.js'; import { testDb } from './config/db.js'; import { ensureAdmin } from './auth/auth.js'; import { loadSchoolSettings } from './settings/schoolSettings.js';
try { await testDb(); await ensureAdmin(); try{await loadSchoolSettings()}catch(e){console.warn('School settings not loaded (run: npm run db:migrate):',e.message)} app.listen(env.port,()=>console.log(`School Management API running on http://localhost:${env.port}`)); }
catch(err){console.error('Server startup failed:',err.message);process.exit(1)}
