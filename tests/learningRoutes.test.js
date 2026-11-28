const assert = require("node:assert/strict");
const http = require("node:http");
const test = require("node:test");
const express = require("express");

const { createLearningRouter } = require("../routes/learningRoutes");

const TEST_NOW = new Date("2025-03-02T12:00:00.000Z");

function createStore() {
  const child = {
    _id: "child-1",
    parent: "parent-1",
    completedItems: [],
    completedModules: [],
    moduleProgress: [],
    prologueCompleted: false,
    currentStreak: 0,
    longestStreak: 0,
    lastActivityDate: null,
    lastStreakUpdateDate: null,
    async save() {},
  };
  const sessions = [];
  let nextId = 1;

  const ChildModel = {
    async findOne({ parent }) {
      return parent === child.parent ? child : null;
    },
    async findOneAndUpdate(filter, update) {
      if (filter.parent !== child.parent) return null;
      const itemIdentifier = update.$addToSet.completedItems;
      if (!child.completedItems.includes(itemIdentifier)) {
        child.completedItems.push(itemIdentifier);
      }
      return child;
    },
  };
  const LearningSessionModel = {
    async findOne({ child: childId, idempotencyKey }) {
      return (
        sessions.find(
          (session) =>
            session.child === childId &&
            session.idempotencyKey === idempotencyKey
        ) || null
      );
    },
    async create(values) {
      if (
        sessions.some(
          (session) =>
            session.child === values.child &&
            session.idempotencyKey === values.idempotencyKey
        )
      ) {
        const error = new Error("duplicate key");
        error.code = 11000;
        throw error;
      }
      const session = { _id: String(nextId++), ...values };
      sessions.push(session);
      return session;
    },
    async distinct(_field, query) {
      return Array.from(
        new Set(
          sessions
            .filter(
              (session) =>
                session.child === query.child &&
                session.activeDurationSeconds >=
                  query.activeDurationSeconds.$gte
            )
            .map((session) => session.localDate)
        )
      );
    },
    async aggregate(pipeline) {
      const match = pipeline[0].$match;
      const totalSeconds = sessions
        .filter(
          (session) =>
            session.child === match.child &&
            session.timezone === match.timezone &&
            session.localDate === match.localDate
        )
        .reduce((sum, session) => sum + session.activeDurationSeconds, 0);
      return totalSeconds ? [{ totalSeconds }] : [];
    },
  };
  const authMiddleware = (req, res, next) => {
    const userByToken = {
      "Bearer parent-token": {
        _id: "parent-1",
        role: "user",
        dailyGoalMinutes: 10,
      },
      "Bearer other-token": {
        _id: "parent-2",
        role: "user",
        dailyGoalMinutes: 10,
      },
    };
    const user = userByToken[req.headers.authorization];
    if (!user) {
      return res.status(401).json({ message: "Authentication required." });
    }
    req.user = user;
    return next();
  };

  return {
    child,
    sessions,
    ChildModel,
    LearningSessionModel,
    authMiddleware,
    now: TEST_NOW,
  };
}

async function startTestServer(store) {
  const app = express();
  app.use(express.json());
  app.use(
    "/api/children",
    createLearningRouter({
      ChildModel: store.ChildModel,
      LearningSessionModel: store.LearningSessionModel,
      authMiddleware: store.authMiddleware,
      nowProvider: () => store.now,
    })
  );
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return server;
}

async function request(server, method, path, body, token) {
  const address = server.address();
  const payload = body === undefined ? undefined : JSON.stringify(body);

  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: address.port,
        path,
        method,
        headers: {
          ...(payload
            ? {
                "Content-Type": "application/json",
                "Content-Length": Buffer.byteLength(payload),
              }
            : {}),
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
    if (payload) req.write(payload);
    req.end();
  });
}

function sessionBody({
  idempotencyKey = "session-key-1",
  activeDurationSeconds = 60,
  startAt = new Date(TEST_NOW.getTime() - 2 * 60 * 1000),
} = {}) {
  const endAt = new Date(startAt.getTime() + 90 * 1000);
  return {
    idempotencyKey,
    startedAt: startAt.toISOString(),
    endedAt: endAt.toISOString(),
    activeDurationSeconds,
    timezone: "UTC",
    moduleId: "prologue",
  };
}

test("session and dashboard routes require authentication and child ownership", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const unauthenticated = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    sessionBody()
  );
  assert.equal(unauthenticated.status, 401);

  const foreignParent = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    sessionBody(),
    "Bearer other-token"
  );
  assert.equal(foreignParent.status, 404);
  assert.equal(store.sessions.length, 0);
});

test("item completion is authenticated, ownership-scoped, and idempotent", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const unauthenticated = await request(
    server,
    "POST",
    "/api/children/me/progress/complete",
    { itemIdentifier: "lesson-1_A" }
  );
  assert.equal(unauthenticated.status, 401);

  const foreignParent = await request(
    server,
    "POST",
    "/api/children/me/progress/complete",
    { itemIdentifier: "lesson-1_A" },
    "Bearer other-token"
  );
  assert.equal(foreignParent.status, 404);
  assert.deepEqual(store.child.completedItems, []);

  const first = await request(
    server,
    "POST",
    "/api/children/me/progress/complete",
    { itemIdentifier: " lesson-1_A " },
    "Bearer parent-token"
  );
  const duplicate = await request(
    server,
    "POST",
    "/api/children/me/progress/complete",
    { itemIdentifier: "lesson-1_A" },
    "Bearer parent-token"
  );
  assert.equal(first.status, 200);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(store.child.completedItems, ["lesson-1_A"]);

  const invalid = await request(
    server,
    "POST",
    "/api/children/me/progress/complete",
    { itemIdentifier: "   " },
    "Bearer parent-token"
  );
  assert.equal(invalid.status, 400);
});

test("session submissions are validated and idempotent", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const invalid = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    sessionBody({ activeDurationSeconds: 100 }),
    "Bearer parent-token"
  );
  assert.equal(invalid.status, 400);

  const body = sessionBody();
  const first = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    body,
    "Bearer parent-token"
  );
  const duplicate = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    body,
    "Bearer parent-token"
  );

  assert.equal(first.status, 201);
  assert.equal(first.body.duplicate, false);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.body.duplicate, true);
  assert.equal(store.sessions.length, 1);
  assert.equal(store.child.currentStreak, 1);

  const conflictingDuplicate = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    sessionBody({
      idempotencyKey: "session-key-1",
      activeDurationSeconds: 45,
    }),
    "Bearer parent-token"
  );
  assert.equal(conflictingDuplicate.status, 409);
});

test("locked module sessions are rejected until Prologue completion", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const response = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    { ...sessionBody(), moduleId: "alphabets" },
    "Bearer parent-token"
  );
  assert.equal(response.status, 403);
  assert.equal(store.sessions.length, 0);
});

test("practice test-taking can be recorded without unlocking Learn modules", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const response = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    { ...sessionBody(), moduleId: "practice" },
    "Bearer parent-token"
  );
  assert.equal(response.status, 201);
  assert.equal(response.body.session.moduleId, "practice");
  assert.equal(store.child.prologueCompleted, false);
});

test("same-day sessions aggregate active time but count as one streak day", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const now = store.now;
  const startOfFirst = new Date(now.getTime() - 4 * 60 * 1000);
  const startOfSecond = new Date(now.getTime() - 2 * 60 * 1000);

  const first = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    sessionBody({
      idempotencyKey: "session-key-1",
      activeDurationSeconds: 60,
      startAt: startOfFirst,
    }),
    "Bearer parent-token"
  );
  const second = await request(
    server,
    "POST",
    "/api/children/me/sessions",
    sessionBody({
      idempotencyKey: "session-key-2",
      activeDurationSeconds: 75,
      startAt: startOfSecond,
    }),
    "Bearer parent-token"
  );
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.equal(store.child.currentStreak, 1);
  assert.equal(store.child.longestStreak, 1);

  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const dashboard = await request(
    server,
    "GET",
    `/api/children/me/dashboard?timezone=UTC`,
    undefined,
    "Bearer parent-token"
  );

  assert.equal(dashboard.status, 200);
  assert.equal(dashboard.body.dashboard.localDate, today);
  assert.equal(dashboard.body.dashboard.todayLearningSeconds, 135);
  assert.equal(dashboard.body.dashboard.dailyGoalMinutes, 10);
  assert.equal(dashboard.body.dashboard.remainingMinutes, 8);
  assert.equal(dashboard.body.dashboard.goalCompletionPercentage, 23);
});

test("module completion requires Prologue items before unlocking alphabet and number completion", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const locked = await request(
    server,
    "POST",
    "/api/children/me/progress/modules/complete",
    { moduleId: "alphabets" },
    "Bearer parent-token"
  );
  assert.equal(locked.status, 403);

  const incompletePrologue = await request(
    server,
    "POST",
    "/api/children/me/progress/modules/complete",
    { moduleId: "prologue" },
    "Bearer parent-token"
  );
  assert.equal(incompletePrologue.status, 409);

  store.child.completedItems = [
    "prologue_tactile_sensitivity",
    "prologue_grid_introduction",
    "prologue_how_to_read",
  ];
  const prologue = await request(
    server,
    "POST",
    "/api/children/me/progress/modules/complete",
    { moduleId: "prologue" },
    "Bearer parent-token"
  );
  assert.equal(prologue.status, 200);
  assert.equal(store.child.prologueCompleted, true);
  assert.ok(prologue.body.progress.unlockedModules.includes("alphabets"));
  assert.ok(prologue.body.progress.unlockedModules.includes("numbers"));

  const alphabet = await request(
    server,
    "POST",
    "/api/children/me/progress/modules/complete",
    { moduleId: "alphabets" },
    "Bearer parent-token"
  );
  assert.equal(alphabet.status, 200);
  assert.ok(alphabet.body.progress.completedModules.includes("alphabets"));
});

test("module resume positions are child-scoped and newer timestamps win", async (t) => {
  const store = createStore();
  const server = await startTestServer(store);
  t.after(() => server.close());

  const newer = "2025-03-02T12:10:00.000Z";
  const saved = await request(
    server,
    "PUT",
    "/api/children/me/progress/modules/alphabets",
    {
      currentIndex: 4,
      currentItemId: "lesson-alpha_E",
      completed: false,
      updatedAt: newer,
    },
    "Bearer parent-token"
  );
  assert.equal(saved.status, 200);

  const stale = await request(
    server,
    "PUT",
    "/api/children/me/progress/modules/alphabets",
    {
      currentIndex: 1,
      currentItemId: "lesson-alpha_B",
      completed: false,
      updatedAt: "2025-03-02T12:09:00.000Z",
    },
    "Bearer parent-token"
  );
  assert.equal(stale.status, 200);
  const position = store.child.moduleProgress.find(
    (entry) => entry.moduleId === "alphabets"
  );
  assert.equal(position.currentIndex, 4);
  assert.equal(position.currentItemId, "lesson-alpha_E");

  const foreign = await request(
    server,
    "PUT",
    "/api/children/me/progress/modules/numbers",
    { currentIndex: 3, currentItemId: "number-3", completed: false },
    "Bearer other-token"
  );
  assert.equal(foreign.status, 404);
});
