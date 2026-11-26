const mongoose = require('mongoose');
require('dotenv').config();
const Lesson = require('../models/Lesson');

const ALPHABETS_C_TO_Z = [
  { character: 'C', braillePattern: [1, 4], explanation: 'The letter C uses dots 1 and 4.' },
  { character: 'D', braillePattern: [1, 4, 5], explanation: 'The letter D uses dots 1, 4 and 5.' },
  { character: 'E', braillePattern: [1, 5], explanation: 'The letter E uses dots 1 and 5.' },
  { character: 'F', braillePattern: [1, 2, 4], explanation: 'The letter F uses dots 1, 2 and 4.' },
  { character: 'G', braillePattern: [1, 2, 4, 5], explanation: 'The letter G uses dots 1, 2, 4 and 5.' },
  { character: 'H', braillePattern: [1, 2, 5], explanation: 'The letter H uses dots 1, 2 and 5.' },
  { character: 'I', braillePattern: [2, 4], explanation: 'The letter I uses dots 2 and 4.' },
  { character: 'J', braillePattern: [2, 4, 5], explanation: 'The letter J uses dots 2, 4 and 5.' },
  { character: 'K', braillePattern: [1, 3], explanation: 'The letter K uses dots 1 and 3.' },
  { character: 'L', braillePattern: [1, 2, 3], explanation: 'The letter L uses dots 1, 2 and 3.' },
  { character: 'M', braillePattern: [1, 3, 4], explanation: 'The letter M uses dots 1, 3 and 4.' },
  { character: 'N', braillePattern: [1, 3, 4, 5], explanation: 'The letter N uses dots 1, 3, 4 and 5.' },
  { character: 'O', braillePattern: [1, 3, 5], explanation: 'The letter O uses dots 1, 3 and 5.' },
  { character: 'P', braillePattern: [1, 2, 3, 4], explanation: 'The letter P uses dots 1, 2, 3 and 4.' },
  { character: 'Q', braillePattern: [1, 2, 3, 4, 5], explanation: 'The letter Q uses dots 1, 2, 3, 4 and 5.' },
  { character: 'R', braillePattern: [1, 2, 3, 5], explanation: 'The letter R uses dots 1, 2, 3 and 5.' },
  { character: 'S', braillePattern: [2, 3, 4], explanation: 'The letter S uses dots 2, 3 and 4.' },
  { character: 'T', braillePattern: [2, 3, 4, 5], explanation: 'The letter T uses dots 2, 3, 4 and 5.' },
  { character: 'U', braillePattern: [1, 3, 6], explanation: 'The letter U uses dots 1, 3 and 6.' },
  { character: 'V', braillePattern: [1, 2, 3, 6], explanation: 'The letter V uses dots 1, 2, 3 and 6.' },
  { character: 'W', braillePattern: [2, 4, 5, 6], explanation: 'The letter W uses dots 2, 4, 5 and 6.' },
  { character: 'X', braillePattern: [1, 3, 4, 6], explanation: 'The letter X uses dots 1, 3, 4 and 6.' },
  { character: 'Y', braillePattern: [1, 3, 4, 5, 6], explanation: 'The letter Y uses dots 1, 3, 4, 5 and 6.' },
  { character: 'Z', braillePattern: [1, 3, 5, 6], explanation: 'The letter Z uses dots 1, 3, 5 and 6.' },
];

async function seedAlphabets() {
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI is not set in environment.');
  }

  await mongoose.connect(process.env.MONGODB_URI);
  console.log('Connected to MongoDB.');

  const lesson = await Lesson.findOne({ _id: '6ad07df9bb19bb64700bf2e7' }) || await Lesson.findOne();
  if (!lesson) {
    throw new Error('No lesson found in database.');
  }

  console.log(`Found lesson: "${lesson.title}" (${lesson._id}). Current items: ${lesson.content.length}`);

  const existingCharacters = new Set(lesson.content.map((item) => item.character.trim().toUpperCase()));
  let addedCount = 0;

  for (const item of ALPHABETS_C_TO_Z) {
    if (!existingCharacters.has(item.character)) {
      lesson.content.push(item);
      existingCharacters.add(item.character);
      addedCount++;
    }
  }

  if (addedCount > 0) {
    await lesson.save();
    console.log(`Successfully added ${addedCount} alphabets (C–Z) to lesson "${lesson.title}". Total characters now: ${lesson.content.length}`);
  } else {
    console.log(`All alphabets are already present. No duplicates added. Total characters: ${lesson.content.length}`);
  }

  await mongoose.disconnect();
  console.log('Done.');
}

seedAlphabets().catch((err) => {
  console.error('Error seeding alphabets:', err);
  process.exit(1);
});
