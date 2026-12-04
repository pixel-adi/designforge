import { Suspense, lazy, type ComponentType } from "react";
import React from "react";
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ScrollToTop } from "@/components/scroll-to-top";
import { SecurityGuard } from "@/components/security-guard";
import { ErrorBoundary } from "@/components/error-boundary";

// Auto-recover once when a new deployment invalidates an old hashed chunk URL
function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err: any) {
      const msg = err?.message || "";
      const isChunkError =
        msg.includes("Failed to fetch dynamically imported module") ||
        msg.includes("Importing a module script failed") ||
        msg.includes("ChunkLoadError") ||
        err?.name === "ChunkLoadError";
      if (isChunkError && typeof window !== "undefined") {
        try {
          const lastReload = Number(sessionStorage.getItem("df_chunk_reload_ts") || "0");
          if (Date.now() - lastReload > 15000) {
            sessionStorage.setItem("df_chunk_reload_ts", String(Date.now()));
            window.location.reload();
            return new Promise<{ default: T }>(() => {});
          }
        } catch {
          // Ignore sessionStorage errors
        }
      }
      throw err;
    }
  });
}

// Lazy-loaded pages — each becomes its own chunk
const Home = lazyWithRetry(() => import("@/pages/home"));
const Mentorship = lazyWithRetry(() => import("@/pages/mentorship"));
const Community = lazyWithRetry(() => import("@/pages/community"));
const FocusBatchPage = lazyWithRetry(() => import("@/pages/focus-batch-page"));
const AboutPage = lazyWithRetry(() => import("@/pages/about-page"));
const JoinUsPage = lazyWithRetry(() => import("@/pages/join-us-page"));
const ApprenticeshipPage = lazyWithRetry(() => import("@/pages/apprenticeship-page"));
const AINativeUX = lazyWithRetry(() => import("@/pages/ai-native-ux"));
const PrivacyPolicy = lazyWithRetry(() => import("@/pages/privacy-policy"));
const TermsOfService = lazyWithRetry(() => import("@/pages/terms-of-service"));
const NotFound = lazyWithRetry(() => import("@/pages/not-found"));

// Admin pages
const AdminLogin = lazyWithRetry(() => import("@/pages/admin/admin-login"));
const AdminLayout = lazyWithRetry(() => import("@/pages/admin/admin-layout"));
const AdminDashboard = lazyWithRetry(() => import("@/pages/admin/admin-dashboard"));
const AdminRanks = lazyWithRetry(() => import("@/pages/admin/admin-ranks"));
const AdminWorkshops = lazyWithRetry(() => import("@/pages/admin/admin-workshops"));
const AdminPrograms = lazyWithRetry(() => import("@/pages/admin/admin-programs"));
const AdminRegistrations = lazyWithRetry(() => import("@/pages/admin/admin-registrations"));
const AdminSubscribers = lazyWithRetry(() => import("@/pages/admin/admin-subscribers"));
const AdminExamQuestions = lazyWithRetry(() => import("@/pages/admin/admin-exam-questions"));
const AdminExamTests = lazyWithRetry(() => import("@/pages/admin/admin-exam-tests"));
const AdminPartBEvaluations = lazyWithRetry(() => import("@/pages/admin/admin-part-b-evaluations"));
const AdminUsers = lazyWithRetry(() => import("@/pages/admin/admin-users"));
const AdminStudyMaterials = lazyWithRetry(() => import("@/pages/admin/admin-study-materials"));
const AdminAssignments = lazyWithRetry(() => import("@/pages/admin/admin-assignments"));
const AdminClassNotes = lazyWithRetry(() => import("@/pages/admin/admin-class-notes"));
const AdminStaff = lazyWithRetry(() => import("@/pages/admin/admin-staff"));
const AdminMentorPlaceholder = lazyWithRetry(() => import("@/pages/admin/admin-mentor-placeholder"));
const AdminPrepTracker = lazyWithRetry(() => import("@/pages/admin/admin-prep-tracker"));
const AdminFinal15 = lazyWithRetry(() => import("@/pages/admin/admin-final15"));

// Candidate Portal
const PortalLogin = lazyWithRetry(() => import("@/pages/portal/login"));
const PortalDashboard = lazyWithRetry(() => import("@/pages/portal/dashboard"));
const PortalTestEngine = lazyWithRetry(() => import("@/pages/portal/test-engine"));
const PortalPrepTracker = lazyWithRetry(() => import("@/pages/portal/prep-tracker"));
const Final15Landing = lazyWithRetry(() => import("@/pages/final15/Final15Landing"));
const Final15Workspace = lazyWithRetry(() => import("@/pages/final15/Final15Workspace"));

// Per-route wrapper — each page gets its own ErrorBoundary so one crash
// doesn't bring down the entire app, just that single page.
function PageWrapper({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary>
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      }>
        {children}
      </Suspense>
    </ErrorBoundary>
  );
}

function Router() {
  return (
    <>
      <ScrollToTop />
      <Switch>
        {/* Public Routes */}
        <Route path="/">{() => <PageWrapper><Home /></PageWrapper>}</Route>
        <Route path="/mentorship">{() => <PageWrapper><Mentorship /></PageWrapper>}</Route>
        <Route path="/community">{() => <PageWrapper><Community /></PageWrapper>}</Route>
        <Route path="/focus-batch">{() => <PageWrapper><FocusBatchPage /></PageWrapper>}</Route>
        <Route path="/about">{() => <PageWrapper><AboutPage /></PageWrapper>}</Route>
        <Route path="/join-us">{() => <PageWrapper><JoinUsPage /></PageWrapper>}</Route>
        <Route path="/apprenticeship">{() => <PageWrapper><ApprenticeshipPage /></PageWrapper>}</Route>
        <Route path="/courses/ai-native-ux">{() => <PageWrapper><AINativeUX /></PageWrapper>}</Route>
        <Route path="/privacy-policy">{() => <PageWrapper><PrivacyPolicy /></PageWrapper>}</Route>
        <Route path="/privacy">{() => <PageWrapper><PrivacyPolicy /></PageWrapper>}</Route>
        <Route path="/terms-of-service">{() => <PageWrapper><TermsOfService /></PageWrapper>}</Route>
        <Route path="/terms-and-conditions">{() => <PageWrapper><TermsOfService /></PageWrapper>}</Route>
        <Route path="/terms">{() => <PageWrapper><TermsOfService /></PageWrapper>}</Route>

        {/* Candidate Portal */}
        <Route path="/final15">{() => <PageWrapper><Final15Landing /></PageWrapper>}</Route>
        <Route path="/student/final15">{() => <PageWrapper><Final15Workspace /></PageWrapper>}</Route>
        <Route path="/portal/login">{() => <PageWrapper><PortalLogin /></PageWrapper>}</Route>
        <Route path="/portal/dashboard">{() => <PageWrapper><PortalDashboard /></PageWrapper>}</Route>
        <Route path="/portal/prep-tracker">{() => <PageWrapper><PortalDashboard /></PageWrapper>}</Route>
        <Route path="/portal/questions">{() => <PageWrapper><PortalDashboard /></PageWrapper>}</Route>
        <Route path="/portal/question-bank">{() => <PageWrapper><PortalDashboard /></PageWrapper>}</Route>
        <Route path="/portal/test/:id">{() => <PageWrapper><PortalTestEngine /></PageWrapper>}</Route>

        {/* Admin Routes */}
        <Route path="/admin">{() => <PageWrapper><AdminLogin /></PageWrapper>}</Route>
        <Route path="/admin/dashboard">
          {() => <PageWrapper><AdminLayout><AdminDashboard /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/prep-tracker">
          {() => <PageWrapper><AdminPrepTracker /></PageWrapper>}
        </Route>
        <Route path="/admin/final15">
          {() => <PageWrapper><AdminFinal15 /></PageWrapper>}
        </Route>
        <Route path="/admin/ranks">
          {() => <PageWrapper><AdminLayout><AdminRanks /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/workshops">
          {() => <PageWrapper><AdminLayout><AdminWorkshops /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/programs">
          {() => <PageWrapper><AdminLayout><AdminPrograms /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/registrations">
          {() => <PageWrapper><AdminLayout><AdminRegistrations /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/subscribers">
          {() => <PageWrapper><AdminLayout><AdminSubscribers /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/exam-questions">
          {() => <PageWrapper><AdminLayout><AdminExamQuestions /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/exam-tests">
          {() => <PageWrapper><AdminLayout><AdminExamTests /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/part-b-evaluations">
          {() => <PageWrapper><AdminLayout><AdminPartBEvaluations /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/users">
          {() => <PageWrapper><AdminLayout><AdminUsers /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/study-materials">
          {() => <PageWrapper><AdminLayout><AdminStudyMaterials /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/assignments">
          {() => <PageWrapper><AdminLayout><AdminAssignments /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/class-notes">
          {() => <PageWrapper><AdminLayout><AdminClassNotes /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/staff">
          {() => <PageWrapper><AdminLayout><AdminStaff /></AdminLayout></PageWrapper>}
        </Route>
        <Route path="/admin/mentors-placeholder">
          {() => <PageWrapper><AdminLayout><AdminMentorPlaceholder /></AdminLayout></PageWrapper>}
        </Route>

        {/* Fallback to 404 */}
        <Route>{() => <PageWrapper><NotFound /></PageWrapper>}</Route>
      </Switch>
    </>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <SecurityGuard />
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
