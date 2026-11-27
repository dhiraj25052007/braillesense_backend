const assert = require("node:assert/strict");
const test = require("node:test");
const mongoose = require("mongoose");

const TestModel = require("../models/Test");
const { setTestQuestions } = require("../utils/testQuestions");

test("replacement questions reference their own generated correct options before validation", async () => {
  const brailleTest = new TestModel({
    title: "Replacement question regression",
    category: "Combined",
    createdBy: new mongoose.Types.ObjectId(),
  });

  setTestQuestions(brailleTest, [
    {
      questionType: "letter",
      braillePattern: [[1]],
      options: [{ label: "A" }, { label: "B" }],
      correctAnswer: "b",
    },
    {
      questionType: "number",
      braillePattern: [[2, 4]],
      options: [{ label: "A" }, { label: "B" }],
      correctAnswer: "A",
    },
  ]);

  await brailleTest.validate();

  const firstQuestion = brailleTest.questions[0];
  const secondQuestion = brailleTest.questions[1];
  const firstCorrectOption = firstQuestion.options.find(
    (option) => option._id.toString() === firstQuestion.correctOption.toString()
  );
  const secondCorrectOption = secondQuestion.options.find(
    (option) => option._id.toString() === secondQuestion.correctOption.toString()
  );

  assert.equal(firstCorrectOption.label, "B");
  assert.equal(secondCorrectOption.label, "A");
  assert.notEqual(
    firstQuestion.correctOption.toString(),
    secondQuestion.correctOption.toString()
  );
});
