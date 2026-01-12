import { type RouteConfig, index, route, prefix } from "@react-router/dev/routes";

export default [
  // Landing page
  index("routes/home.tsx"),

  // API routes
  route("api/analyze-artwork", "routes/api.analyze-artwork.ts"),

  // Auth routes
  ...prefix("auth", [
    route("login", "routes/auth/login.tsx"),
    route("register", "routes/auth/register.tsx"),
    route("callback", "routes/auth/callback.tsx"),
    route("logout", "routes/auth/logout.tsx"),
  ]),

  // Dashboard (protected)
  route("dashboard", "routes/dashboard.tsx"),

  // Collections (protected)
  ...prefix("collections", [
    route("new", "routes/collections/new.tsx"),
    route(":id", "routes/collections/$id.tsx"),
    route(":id/invite", "routes/collections/$id.invite.tsx"),
    route(":id/upload", "routes/collections/$id.upload.tsx"),
    route(":id/settings", "routes/collections/$id.settings.tsx"),
    route(":id/surveys", "routes/collections/$id.surveys._index.tsx"),
    route(":id/surveys/new", "routes/collections/$id.surveys.new.tsx"),
    route(":id/surveys/:surveyId", "routes/collections/$id.surveys.$surveyId.tsx"),
  ]),

  // Public survey routes
  ...prefix("surveys", [
    route(":surveyId/take", "routes/surveys/$surveyId.take.tsx"),
    route(":surveyId/complete", "routes/surveys/$surveyId.complete.tsx"),
  ]),

  // Artwork routes (protected)
  route("artwork/:artworkId", "routes/artwork/$artworkId.tsx"),
  route("artwork/:artworkId/edit", "routes/artwork/$artworkId.edit.tsx"),
] satisfies RouteConfig;
