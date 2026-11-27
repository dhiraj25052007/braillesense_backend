
const mongoose = require("mongoose");
const {
  SUPPORTED_LANGUAGES,
  EXPERIENCE_LEVELS,
  LEGACY_EXPERIENCE_LEVELS,
  ALLOWED_DAILY_GOALS,
  DEFAULT_DAILY_GOAL_MINUTES,
} = require("../utils/learningStats");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      minlength: 8,
    },
    role: {
      type: String,
      enum: ["admin", "user"],
      default: "user",
    },
    preferredLanguage: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
    },
    learnerAge: {
      type: Number,
      min: 1,
      max: 18,
    },
    dailyGoalMinutes: {
      type: Number,
      min: 5,
      max: 120,
      default: DEFAULT_DAILY_GOAL_MINUTES,
      validate: {
        validator(value) {
          return (
            ALLOWED_DAILY_GOALS.includes(value) ||
            (!this.isNew && !this.isModified("dailyGoalMinutes"))
          );
        },
        message: "Daily goal must be 5, 10, 15, 20, or 30 minutes.",
      },
    },
    previousLearningExperience: {
      type: String,
      validate: {
        validator(value) {
          return (
            EXPERIENCE_LEVELS.includes(value) ||
            LEGACY_EXPERIENCE_LEVELS.includes(value)
          );
        },
        message: "Choose a supported learning experience level.",
      },
      default: "beginner",
    },
    onboardingCompleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
