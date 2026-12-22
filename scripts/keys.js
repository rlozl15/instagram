// 배포할 때 넣을 환경 변수를 만들어 화면에 보여 준다. 저장소에 올리지 않는다.
import { randomBytes } from 'node:crypto';
import * as webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log(`CONTROL_KEY=${randomBytes(12).toString('base64url')}`);
console.log('VAPID_SUBJECT=https://배포된-주소');
