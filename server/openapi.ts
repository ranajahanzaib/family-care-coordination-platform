import { z } from "zod";
const str = z.string(),
  date = z.iso.datetime();
const actions: Record<string, z.ZodType> = {
  recipients: z.object({
    name: str.min(1).max(80),
    category: z.enum(["Eldercare", "Childcare"]),
    notes: str.max(500).optional(),
    location: str.max(100).optional(),
  }),
  templates: z.object({
    title: str.min(1).max(100),
    recipient_id: str,
    start: date,
    minutes: z.number().int().positive().max(1440),
    recurrence: z.enum(["daily", "weekly", "monthly"]),
    zone: str.optional(),
    required_count: z.number().int().min(1).max(10).optional(),
  }),
  "shift-action": z.object({
    id: str,
    action: z.enum(["claim", "release", "complete", "cancel", "assign"]),
    user: str.optional(),
    actual: z.number().int().positive().optional(),
  }),
  "move-shift": z.object({ id: str, starts: date }),
  requests: z.object({
    kind: z.enum(["respite", "swap"]),
    shift_id: str.optional(),
    target: str.optional(),
    start: date.optional(),
    end: date.optional(),
  }),
  "request-action": z.object({
    id: str,
    action: z.enum(["accept", "decline", "withdraw"]),
  }),
  capacity: z.object({ hours: z.number().min(0).max(168) }),
  availability: z.object({ start: date, end: date }),
  ledger: z.object({
    minutes: z.number().int().positive().max(10080),
    date: z.iso.date(),
    category: str,
  }),
  plans: z.object({
    title: str,
    hours: z.number().positive(),
    rate: z.number().min(0),
  }),
  invite: z.object({
    email: z.email(),
    role: z.enum(["coordinator", "caregiver", "reader"]),
  }),
  preferences: z.object({
    email_enabled: z.boolean(),
    digest_enabled: z.boolean(),
    digest_day: z.number().int().min(1).max(7).optional(),
    digest_time: str.optional(),
    zone: str.optional(),
    quiet_start: str.optional(),
    quiet_end: str.optional(),
  }),
  "template-state": z.object({ id: str, active: z.boolean() }),
  "escalation-policy": z.object({
    category: str,
    paused: z.boolean(),
    stages: z.array(
      z.object({
        hours: z.number(),
        audience: z.enum(["caregivers", "coordinators", "unresolved"]),
      }),
    ),
  }),
};
for (const key of [
  "revoke-invite",
  "remove-member",
  "transfer-owner",
  "ack-escalation",
])
  actions[key] = z.object({ id: str });
const response = {
  description: "Successful response",
  content: { "application/json": { schema: { type: "object" } } },
};
const operation = (schema?: z.ZodType) => ({
  responses: {
    "200": response,
    "400": { description: "Invalid input" },
    "401": { description: "Authentication required" },
    "403": { description: "Permission denied" },
    "409": { description: "Conflict" },
  },
  ...(schema
    ? {
        requestBody: {
          required: true,
          content: { "application/json": { schema: z.toJSONSchema(schema) } },
        },
      }
    : {}),
});
export function openapi() {
  const paths: Record<string, unknown> = {
    "/api/v1/circles": {
      get: operation(),
      post: operation(z.object({ name: str.min(1).max(80) })),
    },
    "/api/v1/auth/sign-in": { post: operation(z.object({ email: z.email() })) },
    "/api/v1/c/{circle}/workspace": {
      parameters: [
        {
          name: "circle",
          in: "path",
          required: true,
          schema: { type: "string" },
        },
      ],
      get: operation(),
    },
  };
  for (const [key, schema] of Object.entries(actions)) {
    paths["/api/v1/c/{circle}/" + key] = {
      parameters: [
        {
          name: "circle",
          in: "path",
          required: true,
          schema: { type: "string" },
        },
      ],
      post: operation(schema),
    };
  }
  paths["/api/v1/c/{circle}/digest-preview"] = {
    parameters: [
      {
        name: "circle",
        in: "path",
        required: true,
        schema: { type: "string" },
      },
    ],
    post: operation(),
  };
  return {
    openapi: "3.1.0",
    info: { title: "Default Person API", version: "1.0.0" },
    paths,
    components: {
      securitySchemes: {
        session: {
          type: "apiKey",
          in: "cookie",
          name: "better-auth.session_token",
        },
      },
    },
    security: [{ session: [] }],
  };
}
