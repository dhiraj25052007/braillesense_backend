function prepareQuestions(questions) {
  if (!Array.isArray(questions)) {
    throw new Error("Questions must be an array.");
  }

  return questions.map((question) => {
    if (!Array.isArray(question.options)) {
      throw new Error("Every question must have answer options.");
    }

    const answerLabel = String(question.correctAnswer ?? "")
      .trim()
      .toUpperCase();

    const correctOption = question.options.find(
      (option) =>
        String(option.label ?? "").trim().toUpperCase() === answerLabel
    );

    if (!correctOption) {
      throw new Error(
        "The correctAnswer must match one of the option labels."
      );
    }

    return {
      answerLabel,
      question: {
        prompt: question.prompt,
        questionType: question.questionType,
        braillePattern: question.braillePattern,
        options: question.options.map((option) => ({
          label: option.label,
        })),
        marks: question.marks ?? 1,
        explanation: question.explanation ?? "",
      },
    };
  });
}

function setTestQuestions(test, questions) {
  const preparedQuestions = prepareQuestions(questions);
  test.questions = preparedQuestions.map((item) => item.question);

  test.questions.forEach((question, index) => {
    const answerLabel = preparedQuestions[index].answerLabel;
    const correctOption = question.options.find(
      (option) => option.label.trim().toUpperCase() === answerLabel
    );

    if (!correctOption) {
      throw new Error("Could not resolve the correct answer option.");
    }

    question.correctOption = correctOption._id;
  });
}

module.exports = { setTestQuestions };
