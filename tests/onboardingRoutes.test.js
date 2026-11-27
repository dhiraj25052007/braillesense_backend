const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");

const { createOnboardingRouter } = require("../routes/onboardingRoutes");

function createModels() {
  const child = {
    _id: "child-1",
    parent: "parent-1",
    age: 8,
    preferredLanguage: "English",
    async validate() {},
    async save() {},
  };
  const user = {
    _id: "parent-1",
    name: "Parent",
    email: "parent@example.test",
    role: "user",
    preferredLanguage: "English",
    learnerAge: 8,
    dailyGoalMinutes: 15,
    previousLearningExperience: "beginner",
    onboardingCompleted: false,
    async validate() {},
    async save() {},
  };
  const UserModel = {
    async findById(id) {
      return id === user._id ? user : null;
    },
  };
  const ChildModel = {
    async findOne({ parent }) {
      return parent === child.parent ? child : null;
    },
  };
  const authMiddleware = (req, res, next) => {
    if (req.headers.authorization !== "Bearer parent-token") {
      return res.status(401).json({ message: "Authentication required." });
    }
    req.user = { _id: "parent-1", role: "user" };
    return next();
  };
  return { user, child, UserModel, ChildModel, authMiddleware };
}

async function startTestServer(models) {
  const app = express();
  app.use(express.json());
  app.use(
    "/api/auth",
    createOnboardingRouter({
      UserModel: models.UserModel,
      ChildModel: models.ChildModel,
      authMiddleware: models.authMiddleware,
    })
  );
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function patchOnboarding(server, body, token = "Bearer parent-token") {
  const address = server.address();
  const payload = JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: address.port,
        path: "/api/auth/onboarding",
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          ...(token ? { Authorization: token } : {}),
        },
      },
      (res) => {
        let response = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          response += chunk;
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            body: response ? JSON.parse(response) : null,
          });
        });
      }
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

test("onboarding route enforces authentication and uses the authenticated account", async (t) => {
  const models = createModels();
  const server = await startTestServer(models);
  t.after(() => server.close());

  const unauthenticated = await patchOnboarding(
    server,
    { dailyGoalMinutes: 30 },
    null
  );
  assert.equal(unauthenticated.status, 401);

  const attemptedIdentityOverride = await patchOnboarding(server, {
    userId: "another-parent",
    dailyGoalMinutes: 30,
  });
  assert.equal(attemptedIdentityOverride.status, 400);
  assert.equal(models.user.dailyGoalMinutes, 15);
});

test("onboarding route saves partial preferences and only completes when requested", async (t) => {
  const models = createModels();
  models.child.preferredLanguage = "Unsupported legacy value";
  const server = await startTestServer(models);
  t.after(() => server.close());

  const incomplete = await patchOnboarding(server, {
    onboardingCompleted: true,
    learnerAge: 9,
  });
  assert.equal(incomplete.status, 400);
  assert.equal(models.user.onboardingCompleted, false);

  const partial = await patchOnboarding(server, {
    dailyGoalMinutes: 20,
  });
  assert.equal(partial.status, 200);
  assert.equal(partial.body.user.dailyGoalMinutes, 20);
  assert.equal(partial.body.user.onboardingCompleted, false);

  const savedLanguageAndAge = await patchOnboarding(server, {
    preferredLanguage: "Marathi",
    learnerAge: 9,
  });
  assert.equal(savedLanguageAndAge.status, 200);
  const savedExperience = await patchOnboarding(server, {
    previousLearningExperience: "knows basics",
  });
  assert.equal(savedExperience.status, 200);

  const completed = await patchOnboarding(server, {
    onboardingCompleted: true,
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.user.onboardingCompleted, true);
  assert.equal(completed.body.user.learnerAge, 9);
  assert.equal(completed.body.user.preferredLanguage, "Marathi");
  assert.equal(models.child.age, 9);
  assert.equal(models.child.preferredLanguage, "Marathi");
});
