
const express = require("express");
const mongoose = require("mongoose");

const Test = require("../models/Test");
const TestAttempt = require("../models/TestAttempt");
const Child = require("../models/Child");
const { protect } = require("../middleware/authMiddleware");
const { allowRoles } = require("../middleware/roleMiddleware");

const router = express.Router();

const BRAILLE_ALPHABETS = {
  A: { dots: [1], explanation: "The letter A uses dot 1." },
  B: { dots: [1, 2], explanation: "The letter B uses dots 1 and 2." },
  C: { dots: [1, 4], explanation: "The letter C uses dots 1 and 4." },
  D: { dots: [1, 4, 5], explanation: "The letter D uses dots 1, 4 and 5." },
  E: { dots: [1, 5], explanation: "The letter E uses dots 1 and 5." },
  F: { dots: [1, 2, 4], explanation: "The letter F uses dots 1, 2 and 4." },
  G: { dots: [1, 2, 4, 5], explanation: "The letter G uses dots 1, 2, 4 and 5." },
  H: { dots: [1, 2, 5], explanation: "The letter H uses dots 1, 2 and 5." },
  I: { dots: [2, 4], explanation: "The letter I uses dots 2 and 4." },
  J: { dots: [2, 4, 5], explanation: "The letter J uses dots 2, 4 and 5." },
  K: { dots: [1, 3], explanation: "The letter K uses dots 1 and 3." },
  L: { dots: [1, 2, 3], explanation: "The letter L uses dots 1, 2 and 3." },
  M: { dots: [1, 3, 4], explanation: "The letter M uses dots 1, 3 and 4." },
  N: { dots: [1, 3, 4, 5], explanation: "The letter N uses dots 1, 3, 4 and 5." },
  O: { dots: [1, 3, 5], explanation: "The letter O uses dots 1, 3 and 5." },
  P: { dots: [1, 2, 3, 4], explanation: "The letter P uses dots 1, 2, 3 and 4." },
  Q: { dots: [1, 2, 3, 4, 5], explanation: "The letter Q uses dots 1, 2, 3 and 4." },
  R: { dots: [1, 2, 3, 5], explanation: "The letter R uses dots 1, 2, 3 and 5." },
  S: { dots: [2, 3, 4], explanation: "The letter S uses dots 2, 3 and 4." },
  T: { dots: [2, 3, 4, 5], explanation: "The letter T uses dots 2, 3, 4 and 5." },
  U: { dots: [1, 3, 6], explanation: "The letter U uses dots 1, 3 and 6." },
  V: { dots: [1, 2, 3, 6], explanation: "The letter V uses dots 1, 2, 3 and 6." },
  W: { dots: [2, 4, 5, 6], explanation: "The letter W uses dots 2, 4, 5 and 6." },
  X: { dots: [1, 3, 4, 6], explanation: "The letter X uses dots 1, 3, 4 and 6." },
  Y: { dots: [1, 3, 4, 5, 6], explanation: "The letter Y uses dots 1, 3, 4 and 6." },
  Z: { dots: [1, 3, 5, 6], explanation: "The letter Z uses dots 1, 3, 5 and 6." },
};

const BRAILLE_NUMBERS = {
  "1": { dots: [1], explanation: "The number 1 uses dot 1." },
  "2": { dots: [1, 2], explanation: "The number 2 uses dots 1 and 2." },
  "3": { dots: [1, 4], explanation: "The number 3 uses dots 1 and 4." },
  "4": { dots: [1, 4, 5], explanation: "The number 4 uses dots 1, 4 and 5." },
  "5": { dots: [1, 5], explanation: "The number 5 uses dots 1 and 5." },
  "6": { dots: [1, 2, 4], explanation: "The number 6 uses dots 1, 2 and 4." },
  "7": { dots: [1, 2, 4, 5], explanation: "The number 7 uses dots 1, 2, 4 and 5." },
  "8": { dots: [1, 2, 5], explanation: "The number 8 uses dots 1, 2 and 5." },
  "9": { dots: [2, 4], explanation: "The number 9 uses dots 2 and 4." },
  "0": { dots: [2, 4, 5], explanation: "The number 0 uses dots 2, 4 and 5." },
};

function shuffleArray(arr) {
  const result = [...arr];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Prepare questions and temporarily keep the correct answer label
// outside the Mongoose question schema.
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

// Resolve the correct answer label to the generated option ID.
function attachCorrectOptionIds(test, preparedQuestions) {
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

// Never expose correctOption before submission.
function publicTest(test) {
  const data = test.toObject();

  data.questions = data.questions.map((question) => {
    const { correctOption, ...safeQuestion } = question;
    return safeQuestion;
  });

  return data;
}

// ADMIN: Create a new unpublished test.
router.post(
  "/",
  protect,
  allowRoles("admin"),
  async (req, res) => {
    try {
      const {
        title,
        description,
        language,
        category,
        difficulty,
        questions,
      } = req.body;

      if (!title || !category || !Array.isArray(questions)) {
        return res.status(400).json({
          message: "Title, category, and questions are required.",
        });
      }

      const prepared = prepareQuestions(questions);

      const test = new Test({
        title,
        description,
        language,
        category,
        difficulty,
        brailleGrade: 1,
        questions: prepared.map((item) => item.question),
        isPublished: false,
        createdBy: req.user._id,
      });

      attachCorrectOptionIds(test, prepared);

      await test.save();

      return res.status(201).json({
        message: "Test created successfully. It is not published yet.",
        test: publicTest(test),
      });
    } catch (error) {
      return res.status(400).json({
        message: error.message || "Could not create the test.",
      });
    }
  }
);

// ADMIN: Publish a test.
router.patch(
  "/:id/publish",
  protect,
  allowRoles("admin"),
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Invalid test ID." });
      }

      const test = await Test.findById(req.params.id);

      if (!test) {
        return res.status(404).json({ message: "Test not found." });
      }

      test.isPublished = true;
      await test.save();

      return res.json({
        message: "Test published successfully.",
        test: publicTest(test),
      });
    } catch (error) {
      return res.status(500).json({
        message: "Could not publish the test.",
      });
    }
  }
);

// ADMIN: Update an existing test.
router.patch(
  "/:id",
  protect,
  allowRoles("admin"),
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Invalid test ID." });
      }

      const test = await Test.findById(req.params.id);

      if (!test) {
        return res.status(404).json({ message: "Test not found." });
      }

      const {
        title,
        description,
        language,
        category,
        difficulty,
        questions,
        isPublished,
      } = req.body;

      if (title !== undefined) test.title = title;
      if (description !== undefined) test.description = description;
      if (language !== undefined) test.language = language;
      if (category !== undefined) test.category = category;
      if (difficulty !== undefined) test.difficulty = difficulty;
      if (isPublished !== undefined) test.isPublished = isPublished;

      if (Array.isArray(questions)) {
        const prepared = prepareQuestions(questions);
        test.questions = prepared.map((item) => item.question);
        await test.save();
        attachCorrectOptionIds(test, prepared);
      }

      await test.save();

      return res.json({
        message: "Test updated successfully.",
        test: publicTest(test),
      });
    } catch (error) {
      if (
        error.name === "ValidationError" ||
        error.message.includes("correctAnswer") ||
        error.message.includes("Questions") ||
        error.message.includes("option")
      ) {
        return res.status(400).json({
          message: error.message || "Validation failed.",
        });
      }

      return res.status(500).json({
        message: "Could not update the test.",
      });
    }
  }
);

// USER: List published tests (Admin-created only).
router.get("/published", protect, async (req, res) => {
  try {
    const tests = await Test.find({
      isPublished: true,
      isPersonalized: { $ne: true },
    })
      .select("-questions.correctOption")
      .sort({ createdAt: -1 });

    return res.json({ tests });
  } catch (error) {
    return res.status(500).json({
      message: "Could not load published tests.",
    });
  }
});

// ADMIN: List ALL admin-created tests (published and unpublished).
router.get(
  "/admin",
  protect,
  allowRoles("admin"),
  async (req, res) => {
    try {
      const tests = await Test.find({ isPersonalized: { $ne: true } })
        .select("-questions.correctOption")
        .sort({ createdAt: -1 });

      return res.json({ tests });
    } catch (error) {
      return res.status(500).json({
        message: "Could not load tests.",
      });
    }
  }
);

// ADMIN: Get one test with full details (published or not).
router.get(
  "/admin/:id",
  protect,
  allowRoles("admin"),
  async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ message: "Invalid test ID." });
      }

      const test = await Test.findById(req.params.id).select(
        "-questions.correctOption"
      );

      if (!test) {
        return res.status(404).json({ message: "Test not found." });
      }

      return res.json({ test });
    } catch (error) {
      return res.status(500).json({
        message: "Could not load the test.",
      });
    }
  }
);

// ==========================================
// USER: Get personalized practice status and eligible items
// GET /api/tests/personalized-practice/status
// ==========================================
router.get(
  "/personalized-practice/status",
  protect,
  allowRoles("user"),
  async (req, res) => {
    try {
      const child = await Child.findOne({ parent: req.user._id });

      if (!child) {
        return res.status(404).json({ message: "Child profile not found." });
      }

      const completedItems = child.completedItems || [];
      const completedAlphabets = Array.from(
        new Set(
          completedItems
            .map((id) =>
              id.includes("_")
                ? id.split("_").pop().trim().toUpperCase()
                : id.trim().toUpperCase()
            )
            .filter((char) => /^[A-Z]$/.test(char) && BRAILLE_ALPHABETS[char])
        )
      ).sort();

      const completedNumbers = Array.from(
        new Set(
          completedItems
            .map((id) =>
              id.includes("_") ? id.split("_").pop().trim() : id.trim()
            )
            .filter((char) => /^[0-9]+$/.test(char) && BRAILLE_NUMBERS[char])
        )
      ).sort((a, b) => Number(a) - Number(b));

      return res.json({
        childName: child.name,
        completedAlphabets,
        completedNumbers,
        lettersEligible: completedAlphabets.length >= 2,
        numbersEligible: completedNumbers.length >= 2,
        combinedEligible:
          completedAlphabets.length + completedNumbers.length >= 2,
      });
    } catch (error) {
      console.error("Personalized status error:", error);
      return res.status(500).json({
        message: "Could not load personalized practice status.",
      });
    }
  }
);

// ==========================================
// USER: Generate or retrieve a personalized practice quiz
// based on the child's completed learning progress.
// POST /api/tests/personalized-practice
// Body: { category?: "Letters" | "Numbers" | "Combined" }
// ==========================================
router.post(
  "/personalized-practice",
  protect,
  allowRoles("user"),
  async (req, res) => {
    try {
      const category = req.body.category || "Letters";

      if (!["Letters", "Numbers", "Combined"].includes(category)) {
        return res.status(400).json({
          message: "Invalid category. Must be Letters, Numbers, or Combined.",
        });
      }

      const child = await Child.findOne({ parent: req.user._id });

      if (!child) {
        return res.status(404).json({ message: "Child profile not found." });
      }

      const completedItems = child.completedItems || [];
      const completedAlphabets = Array.from(
        new Set(
          completedItems
            .map((id) =>
              id.includes("_")
                ? id.split("_").pop().trim().toUpperCase()
                : id.trim().toUpperCase()
            )
            .filter((char) => /^[A-Z]$/.test(char) && BRAILLE_ALPHABETS[char])
        )
      ).sort();

      const completedNumbers = Array.from(
        new Set(
          completedItems
            .map((id) =>
              id.includes("_") ? id.split("_").pop().trim() : id.trim()
            )
            .filter((char) => /^[0-9]+$/.test(char) && BRAILLE_NUMBERS[char])
        )
      ).sort((a, b) => Number(a) - Number(b));

      let eligibleItems = [];
      if (category === "Letters") {
        eligibleItems = completedAlphabets;
      } else if (category === "Numbers") {
        eligibleItems = completedNumbers;
      } else {
        eligibleItems = [...completedAlphabets, ...completedNumbers];
      }

      const typeLabel =
        category === "Combined"
          ? "letters or numbers"
          : category.toLowerCase();

      if (eligibleItems.length === 0) {
        return res.status(200).json({
          eligible: false,
          category,
          eligibleCount: 0,
          eligibleItems: [],
          message: `You have not marked any ${typeLabel} as learned yet. Go to the Learn tab and mark characters as learned to unlock your personalized quiz!`,
          test: null,
        });
      }

      if (eligibleItems.length < 2) {
        return res.status(200).json({
          eligible: false,
          category,
          eligibleCount: eligibleItems.length,
          eligibleItems,
          message: `You have marked only ${eligibleItems.length} item (${eligibleItems.join(
            ", "
          )}) as learned. Mark at least 2 items as learned to unlock personalized practice!`,
          test: null,
        });
      }

      // Build questions ONLY from eligible items
      const questions = eligibleItems.map((targetChar) => {
        const isLetter = /^[A-Z]$/.test(targetChar);
        const meta = isLetter
          ? BRAILLE_ALPHABETS[targetChar]
          : BRAILLE_NUMBERS[targetChar];
        const pattern = [meta.dots];

        // Pick distractors ONLY from other completed items in eligibleItems
        const otherEligible = eligibleItems.filter((c) => c !== targetChar);
        const shuffledOthers = shuffleArray(otherEligible);
        const chosenDistractors = shuffledOthers.slice(0, 3);
        const allOptionLabels = shuffleArray([targetChar, ...chosenDistractors]);

        const options = allOptionLabels.map((lbl) => ({
          _id: new mongoose.Types.ObjectId(),
          label: lbl,
        }));

        const correctOption = options.find((opt) => opt.label === targetChar);

        return {
          prompt: "Which character does this Braille pattern represent?",
          questionType: isLetter ? "letter" : "number",
          braillePattern: pattern,
          options,
          correctOption: correctOption._id,
          marks: 1,
          explanation: meta.explanation,
        };
      });

      // Clean up any previous personalized test for this user and category
      await Test.deleteMany({
        createdBy: req.user._id,
        isPersonalized: true,
        category,
      });

      const test = new Test({
        title: `Personalized ${category} Practice (${child.name})`,
        description: `Personalized practice quiz based on ${child.name}'s completed ${typeLabel} (${eligibleItems.join(
          ", "
        )}).`,
        language: child.preferredLanguage || "English",
        category,
        difficulty: "Beginner",
        brailleGrade: 1,
        questions,
        isPublished: true,
        isPersonalized: true,
        createdBy: req.user._id,
      });

      await test.save();

      return res.status(201).json({
        eligible: true,
        category,
        eligibleCount: eligibleItems.length,
        eligibleItems,
        test: publicTest(test),
      });
    } catch (error) {
      console.error("Personalized quiz generation error:", error);
      return res.status(500).json({
        message: error.message || "Could not generate personalized practice quiz.",
      });
    }
  }
);

// USER: Get one published test without correct answers.
router.get("/:id", protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid test ID." });
    }

    const test = await Test.findOne({
      _id: req.params.id,
      isPublished: true,
    });

    if (!test) {
      return res.status(404).json({
        message: "Published test not found.",
      });
    }

    return res.json({ test: publicTest(test) });
  } catch (error) {
    return res.status(500).json({
      message: "Could not load the test.",
    });
  }
});

// USER: Submit answers and let the server calculate the score.
router.post("/:id/submit", protect, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: "Invalid test ID." });
    }

    const test = await Test.findOne({
      _id: req.params.id,
      isPublished: true,
    });

    if (!test) {
      return res.status(404).json({
        message: "Published test not found.",
      });
    }

    const submittedAnswers = req.body.answers;

    if (!Array.isArray(submittedAnswers)) {
      return res.status(400).json({
        message: "Answers must be provided as an array.",
      });
    }

    const questionIds = test.questions.map((q) => q._id.toString());

    const submittedIds = submittedAnswers.map((answer) =>
      String(answer.questionId ?? "")
    );

    if (
      new Set(submittedIds).size !== submittedIds.length ||
      submittedIds.some((id) => !questionIds.includes(id))
    ) {
      return res.status(400).json({
        message: "Answers contain duplicate or invalid question IDs.",
      });
    }

    const answerMap = new Map(
      submittedAnswers.map((answer) => [
        String(answer.questionId),
        answer.selectedOption
          ? String(answer.selectedOption)
          : null,
      ])
    );

    let correctAnswers = 0;
    let score = 0;
    let totalMarks = 0;

    const savedAnswers = test.questions.map((question) => {
      const marks = question.marks;

      const selectedId =
        answerMap.get(question._id.toString()) ?? null;

      const selectedOption = selectedId
        ? question.options.find(
            (option) => option._id.toString() === selectedId
          )
        : null;

      if (selectedId && !selectedOption) {
        throw new Error("An answer contains an invalid option ID.");
      }

      const isCorrect =
        selectedOption !== null &&
        selectedOption !== undefined &&
        selectedOption._id.toString() ===
          question.correctOption.toString();

      totalMarks += marks;

      if (isCorrect) {
        correctAnswers += 1;
        score += marks;
      }

      return {
        questionId: question._id,
        selectedOption: selectedOption
          ? selectedOption._id
          : null,
        isCorrect,
        marksAwarded: isCorrect ? marks : 0,
      };
    });

    const percentage =
      totalMarks > 0
        ? Math.round((score / totalMarks) * 10000) / 100
        : 0;

    const attempt = await TestAttempt.create({
      user: req.user._id,
      test: test._id,
      answers: savedAnswers,
      totalQuestions: test.questions.length,
      correctAnswers,
      totalMarks,
      score,
      percentage,
    });

    // Return answer review only after the submission is graded.
    const review = test.questions.map((question) => {
      const submitted = savedAnswers.find(
        (answer) =>
          answer.questionId.toString() ===
          question._id.toString()
      );

      const correct = question.options.find(
        (option) =>
          option._id.toString() ===
          question.correctOption.toString()
      );

      return {
        questionId: question._id,
        selectedOption: submitted.selectedOption,
        correctOption: correct._id,
        correctAnswer: correct.label,
        isCorrect: submitted.isCorrect,
        marksAwarded: submitted.marksAwarded,
        explanation: question.explanation,
      };
    });

    return res.status(201).json({
      message: "Test submitted successfully.",
      result: {
        attemptId: attempt._id,
        totalQuestions: attempt.totalQuestions,
        correctAnswers: attempt.correctAnswers,
        totalMarks: attempt.totalMarks,
        score: attempt.score,
        percentage: attempt.percentage,
      },
      review,
    });
  } catch (error) {
    if (error.message === "An answer contains an invalid option ID.") {
      return res.status(400).json({ message: error.message });
    }

    console.error("Test submission error:", error.message);

    return res.status(500).json({
      message: "Could not submit the test.",
    });
  }
});

// USER: View their own attempt history.
router.get("/my-attempts/history", protect, async (req, res) => {
  try {
    const attempts = await TestAttempt.find({
      user: req.user._id,
    })
      .populate("test", "title category difficulty language")
      .sort({ completedAt: -1 });

    return res.json({ attempts });
  } catch (error) {
    return res.status(500).json({
      message: "Could not load your test history.",
    });
  }
});

module.exports = router;
