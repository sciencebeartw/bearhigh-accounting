import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
const app=getApps()[0] || initializeApp({projectId:'bearhigh'});
export async function isAccountingAdmin(header) {
  const token=header?.match(/^Bearer (\S+)$/)?.[1];
  if(!token)return false;
  try{
    const user=await getAuth(app).verifyIdToken(token);
    return user.email_verified===true && user.email==='neatnelsonhuang@gmail.com' && user.firebase?.sign_in_provider==='google.com';
  }catch{return false;}
}
