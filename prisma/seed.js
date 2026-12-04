require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { hashId } = require('../lib');
const prisma = new PrismaClient();
const day = 864e5;
(async () => {
  await prisma.user.upsert({
    where: { email: 'admin@evoting.uz' }, update: {},
    create: { name: 'Administrator', email: 'admin@evoting.uz', role: 'ADMIN', password: await bcrypt.hash('admin123', 10),
      passportHash: hashId('ADMIN-PASSPORT'), pinflHash: hashId('ADMIN-PINFL'), passportMask: 'ADMIN', pinflMask: 'ADMIN', birthDate: new Date('1990-01-01') }
  });
  if (await prisma.election.count() === 0) {
    await prisma.election.create({ data: {
      title: 'Shahar kengashi raisi saylovi (namunaviy)',
      description: 'Standart faol saylov. Har bir fuqaro bitta pasport bilan faqat bir marta ovoz bera oladi.',
      startsAt: new Date(Date.now() - day), endsAt: new Date(Date.now() + 30 * day),
      candidates: { create: [
        { name: 'Azizbek Karimov', party: 'Yangi Kelajak', bio: 'Iqtisodchi, 12 yillik tajriba. Dasturi: raqamli xizmatlar va yangi ish o‘rinlari.' },
        { name: 'Dilnoza Rahimova', party: 'Taraqqiyot', bio: 'Shifokor va jamoat faoli. Dasturi: sog‘liqni saqlash va ta’limni rivojlantirish.' },
        { name: 'Sardor Usmonov', party: 'Adolat', bio: 'Huquqshunos. Dasturi: shaffof boshqaruv va fuqarolar huquqlari himoyasi.' } ] } } });
    await prisma.election.create({ data: {
      title: 'Mahalla fuqarolar yig‘ini raisi saylovi (rejalashtirilgan)',
      description: 'Tez orada boshlanadi. Nomzodlar ro‘yxati e’lon qilinadi.',
      startsAt: new Date(Date.now() + 14 * day), endsAt: new Date(Date.now() + 21 * day) } });
  }
  console.log('Tayyor. Admin: admin@evoting.uz / admin123');
})().finally(() => prisma.$disconnect());
