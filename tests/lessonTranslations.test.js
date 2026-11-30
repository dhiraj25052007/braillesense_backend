const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Lesson = require("../models/Lesson");

const baseLesson = {
  title: "Grade 1 Alphabets",
  description: "English Grade 1 letters",
  language: "English",
  category: "Letters",
  difficulty: "Beginner",
  isPublished: true,
  createdBy: new mongoose.Types.ObjectId(),
  content: [
    {
      character: "A",
      braillePattern: [1],
      explanation: "Grade 1 Braille letter A uses dot 1.",
    },
  ],
};

test("legacy English-only lessons remain valid", async () => {
  const lesson = new Lesson(baseLesson);

  await lesson.validate();
  assert.equal(lesson.content[0].explanation, baseLesson.content[0].explanation);
  assert.equal(lesson.translations, undefined);
  assert.equal(lesson.content[0].translations, undefined);
});

test("lesson metadata and item explanations accept Hindi and Marathi translations", async () => {
  const lesson = new Lesson({
    ...baseLesson,
    translations: {
      hi: {
        title: "अंग्रेज़ी वर्णमाला",
        description: "अंग्रेज़ी ग्रेड 1 के अक्षर",
      },
      mr: {
        title: "इंग्रजी वर्णमाला",
        description: "इंग्रजी ग्रेड १ मधील अक्षरे",
      },
    },
    content: [
      {
        ...baseLesson.content[0],
        translations: {
          hi: { explanation: "हिंदी में अक्षर A" },
          mr: { explanation: "मराठीत अक्षर A" },
        },
      },
    ],
  });

  await lesson.validate();
  assert.equal(lesson.translations.hi.title, "अंग्रेज़ी वर्णमाला");
  assert.equal(lesson.translations.mr.description, "इंग्रजी ग्रेड १ मधील अक्षरे");
  assert.equal(lesson.content[0].translations.hi.explanation, "हिंदी में अक्षर A");
  assert.equal(lesson.content[0].translations.mr.explanation, "मराठीत अक्षर A");
});
