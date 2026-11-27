
const mongoose = require("mongoose");

const brailleDotsValidator = {
  validator: function (dots) {
    return (
      Array.isArray(dots) &&
      dots.every(
        (dot) => Number.isInteger(dot) && dot >= 1 && dot <= 6
      ) &&
      new Set(dots).size === dots.length
    );
  },
  message: "Braille dots must be unique integers between 1 and 6.",
};

const optionSchema = new mongoose.Schema(
  {
    // The visible answer, for example "A", "B", or "7".
    label: {
      type: String,
      required: true,
      trim: true,
      maxlength: 30,
    },
  },
  { _id: true }
);

const questionSchema = new mongoose.Schema(
  {
    // The learner identifies the character represented by this pattern.
    prompt: {
      type: String,
      trim: true,
      default: "Which character does this Braille pattern represent?",
      maxlength: 300,
    },

    questionType: {
      type: String,
      enum: ["letter", "number"],
      required: true,
    },

    // One Braille cell, or a sequence of cells where needed.
    // Each inner array contains the raised dot numbers for one cell.
    braillePattern: {
      type: [[Number]],
      required: true,
      validate: {
        validator: function (cells) {
          return (
            Array.isArray(cells) &&
            cells.length >= 1 &&
            cells.length <= 20 &&
            cells.every(
              (dots) =>
                Array.isArray(dots) &&
                brailleDotsValidator.validator(dots)
            )
          );
        },
        message:
          "Provide 1–20 Braille cells with unique dot numbers from 1 to 6.",
      },
    },

    options: {
      type: [optionSchema],
      required: true,
      validate: {
        validator: function (options) {
          if (options.length < 2 || options.length > 6) {
            return false;
          }

          const labels = options.map((option) =>
            option.label.trim().toUpperCase()
          );

          return new Set(labels).size === labels.length;
        },
        message:
          "Each question needs 2–6 options with unique labels.",
      },
    },

    // References an option's _id. Do not send this field to the learner
    // before the answer has been submitted.
    correctOption: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    marks: {
      type: Number,
      min: 1,
      max: 100,
      default: 1,
    },

    explanation: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },
  },
  { _id: true }
);

const testSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: "",
    },

    language: {
      type: String,
      enum: ["English", "Hindi", "Marathi"],
      default: "English",
      required: true,
    },

    category: {
      type: String,
      enum: ["Letters", "Numbers", "Combined"],
      required: true,
    },

    difficulty: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced"],
      default: "Beginner",
    },

    brailleGrade: {
      type: Number,
      enum: [1],
      default: 1,
      required: true,
    },

    questions: {
      type: [questionSchema],
      required: true,
      validate: {
        validator: function (questions) {
          return questions.length >= 1 && questions.length <= 100;
        },
        message: "A test must contain between 1 and 100 questions.",
      },
    },

    isPublished: {
      type: Boolean,
      default: false,
    },

    isPersonalized: {
      type: Boolean,
      default: false,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true }
);

// Check that every correct answer references an option
// belonging to the same question.
testSchema.pre("validate", function () {
  for (const question of this.questions) {
    const correctOptionExists = question.options.some(
      (option) =>
        question.correctOption &&
        option._id.toString() === question.correctOption.toString()
    );

    if (!correctOptionExists) {
      question.invalidate(
        "correctOption",
        "The correct option must belong to this question."
      );
    }
  }

  for (const question of this.questions) {
    const expectedType =
      question.questionType === "letter" ? "Letters" : "Numbers";

    if (this.category && this.category !== "Combined" && this.category !== expectedType) {
      question.invalidate(
        "questionType",
        "Question type must match the test category."
      );
    }
  }
});

module.exports = mongoose.model("Test", testSchema);
