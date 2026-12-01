import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { classifyCalendar } from './calendar.mjs';

import { isAccountingAdmin } from './auth.mjs';
const key=defineSecret('BEARHIGH_OPENAI_API_KEY');
export const bearhighCalendarReview=onRequest({
  region:'asia-east1', secrets:[key], maxInstances:2, timeoutSeconds:90,
  cors:['https://www.sciencebear.com.tw','https://sciencebeartw.github.io']
},async(req,res)=>{
  res.set('Cache-Control','no-store');
  if (req.method!=='POST') return res.sendStatus(405);
  if (!await isAccountingAdmin(req.get('authorization'))) return res.sendStatus(403);
  try { res.json({indices:await classifyCalendar(req.body || {},key.value())}); }
  catch(e) { res.sendStatus(e.message==='invalid-input'?400:502); }
});
