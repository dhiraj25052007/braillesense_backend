
const mongoose = require("mongoose");

const lessonTranslationsSchema = new mongoose.Schema(
  {
    hi: {
      title: { type: String, trim: true },
      description: { type: String, trim: true },
    },
    mr: {
      title: { type: String, trim: true },
      description: { type: String, trim: true },
    },
  },
  { _id: false }
);

const itemTranslationsSchema = new mongoose.Schema(
  {
    hi: {
      explanation: { type: String, trim: true },
    },
    mr: {
      explanation: { type: String, trim: true },
    },
  },
  { _id: false }
);

const lessonSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },

    description: {
      type: String,
      required: true,
      trim: true,
    },

    translations: {
      type: lessonTranslationsSchema,
      default: undefined,
    },

    language: {
      type: String,
      enum: ["English", "Hindi", "Marathi"],
      default: "English",
      required: true,
    },

    category: {
      type: String,
      enum: ["Letters", "Numbers", "Words", "Basics"],
      required: true,
    },

    difficulty: {
      type: String,
      enum: ["Beginner", "Intermediate", "Advanced"],
      default: "Beginner",
    },

    // Learning items, such as a letter, number, or word
    content: [
      {
        character: {
          type: String,
          required: true,
          trim: true,
        },

        braillePattern: {
          type: [Number],
          required: true,
          validate: {
            validator: function (dots) {
              return (
                dots.every(
                  (dot) =>
                    Number.isInteger(dot) &&
                    dot >= 1 &&
                    dot <= 6
                ) &&
                new Set(dots).size === dots.length
              );
            },
            message:
              "Braille dots must be unique integers between 1 and 6.",
          },
        },

        explanation: {
          type: String,
          trim: true,
          default: "",
        },

        translations: {
          type: itemTranslationsSchema,
          default: undefined,
        },
      },
    ],

    // Only published lessons are visible to learners
    isPublished: {
      type: Boolean,
      default: false,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Lesson", lessonSchema);
