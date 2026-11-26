
const mongoose = require("mongoose");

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

    language: {
      type: String,
      enum: ["English", "Hindi"],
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
