import { protectedProcedure, publicProcedure, t } from "../init";
import { publicCoursesInputSchemas } from "../inputs/public-courses";
import { outputSchemas } from "../outputs";

export const publicCoursesRouter = t.router({
  status: protectedProcedure
    .input(publicCoursesInputSchemas["publicCourses.status"])
    .output(outputSchemas["publicCourses.status"])
    .query(({ ctx, input }) => ctx.call("publicCourses.status", input)),
  publish: protectedProcedure
    .input(publicCoursesInputSchemas["publicCourses.publish"])
    .output(outputSchemas["publicCourses.publish"])
    .mutation(({ ctx, input }) => ctx.call("publicCourses.publish", input)),
  report: publicProcedure
    .input(publicCoursesInputSchemas["publicCourses.report"])
    .output(outputSchemas["publicCourses.report"])
    .mutation(({ ctx, input }) => ctx.call("publicCourses.report", input)),
  requestChannelOptOut: publicProcedure
    .input(publicCoursesInputSchemas["publicCourses.requestChannelOptOut"])
    .output(outputSchemas["publicCourses.requestChannelOptOut"])
    .mutation(({ ctx, input }) => ctx.call("publicCourses.requestChannelOptOut", input)),
  unpublish: protectedProcedure
    .input(publicCoursesInputSchemas["publicCourses.unpublish"])
    .output(outputSchemas["publicCourses.unpublish"])
    .mutation(({ ctx, input }) => ctx.call("publicCourses.unpublish", input)),
});
