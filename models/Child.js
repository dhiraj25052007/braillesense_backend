
const mongoose = require("mongoose");

const childSchema = new mongoose.Schema(
  {
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    age: {
      type: Number,
      required: true,
      min: 1,
      max: 18,
    },
    preferredLanguage: {
      type: String,
      enum: ["English", "Hindi"],
      default: "English",
    },
    // Track learning progress: array of completed item identifiers (e.g. `${lessonId}_${character}`)
    completedItems: {
      type: [String],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Child", childSchema);
