# eVote — shaffof elektron ovoz berish (Node.js + Express + Prisma + MySQL)

## Ishga tushirish
1. `.env` da `DATABASE_URL` ichiga MySQL parolingizni yozing.
2. `npm install`
3. Eski baza bo'lsa to'liq yangilash: `npx prisma migrate reset --force` (jadval + seed). Yangi bo'lsa: `npx prisma migrate dev --name v2` va `npm run seed`
4. `npm start` → http://localhost:3000
Admin: admin@evoting.uz / admin123

## QR telefonda ochilishi uchun
`.env` da `BASE_URL` ga kompyuteringiz IP manzilini yozing (masalan http://192.168.1.10:3000).

## Haqiqiy shaxs tasdiqlash
`server.js` dagi `verifyIdentity()` funksiyasiga OneID / MyID integratsiyasi ulanadi. Hozir u demo (har doim true).
