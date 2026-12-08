import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Sparkles, Calendar, Rocket, Zap, Wrench, CheckCircle2, ChevronRight, Bell } from 'lucide-react';

export interface WeeklyRelease {
  version: string;
  weekLabel: string;
  releaseDate: string; // Indian date format e.g. "Wed 23 Sep 2026"
  isLatest?: boolean;
  items: {
    type: 'feature' | 'improvement' | 'fix';
    title: string;
    description: string;
  }[];
}

export const PORTAL_RELEASES: WeeklyRelease[] = [
  {
    version: 'v2.14.0',
    weekLabel: 'Final 15: 22 NID Streams, Multi-Select & Exam Review Fix',
    releaseDate: 'Tue 08 Dec 2026',
    isLatest: true,
    items: [
      {
        type: 'feature',
        title: 'All 22 Official NID Streams (Including New Media Design & SDM)',
        description: 'Updated the Final 15 diagnostic with the complete 22-discipline NID list—including New Media Design and Strategic Design Management (SDM)—and enabled multi-select so your 15-day briefs blend across all your chosen disciplines.',
      },
      {
        type: 'feature',
        title: '4-Step Studio Session Flow & Focus Batch Calibration',
        description: 'Every day in the 15-Day Tracker now follows a clear 4-step studio flow (Warm-Up → Main Studio Brief → Support/Audit → Wrap-Up) with Focus Batch evaluation sync.',
      },
      {
        type: 'fix',
        title: 'In-App Exam Review Lightbox & Faster Portal Loading',
        description: 'Fixed "View Full" on Part B sketches inside Exam Review with an in-app fullscreen lightbox (supporting images and PDFs), plus instant portal caching and faster navigation.',
      },
    ],
  },
  {
    version: 'v2.13.0',
    weekLabel: 'Designforge Final 15 — Personalised 15-Day Study Plan',
    releaseDate: 'Fri 04 Dec 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Final 15 Diagnostic & Design Personality Archetype',
        description: 'Take a 12–15 minute diagnostic from the Final 15 Plan menu to uncover your 8-skill readiness map, Design Personality Archetype, and Target Stream strategy for B.Des or M.Des.',
      },
      {
        type: 'feature',
        title: 'Non-Repetitive 15-Day Tracker & 1-Click Practice Links',
        description: 'Every day includes distinct stream-matched design briefs, expandable step-by-step instructions, a Busy-Day Backup Mode, and 1-click links into the Question Bank.',
      },
      {
        type: 'improvement',
        title: 'Visual Readiness PDF, 15-Day Schedule PDF & Editable Excel',
        description: 'Download your personalised Readiness Report PDF with visual skill charts, printable 15-day timetable PDF, or editable Excel (.xlsx) tracker from the Final 15 workspace.',
      },
    ],
  },
  {
    version: 'v2.12.0',
    weekLabel: 'Best Sketches Gallery & 2-Part Part B Feedback',
    releaseDate: 'Thu 03 Dec 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Best Sketches Reference Gallery (B.Des & M.Des)',
        description: 'Browse standout Part B submissions curated by mentors under Resources → Best Sketches. Filter by Exam (NID, UCEED, CEED), Degree Level (B.Des / M.Des), or Topic, and inspect zoomable multi-page sketches alongside 5-axis rubric scores and mentor highlights.',
      },
      {
        type: 'feature',
        title: 'Structured 2-Part Part B Mentor Feedback',
        description: 'Your Part B evaluation reviews now separate feedback into What went well and What didn\'t go well, paired with numbered actionable drills, real-world design precedents to study, and stricter exam-jury marking calibration.',
      },
      {
        type: 'fix',
        title: 'Question Bank Pagination, M.Des Filters & Automatic Cache Cleanup',
        description: 'Fixed Question Bank pagination past page 2, restored M.Des + NID DAT filtering, improved Extended Mock Test visibility, cleaned up Detailed Test History card wrapping, and added automatic startup browser cache cleanup.',
      },
    ],
  },
  {
    version: 'v2.11.0',
    weekLabel: 'Question Bank V2: Streams, Current Affairs & High-Speed Search',
    releaseDate: 'Fri 27 Nov 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Current Affairs Context-Card Prompts & Studio Drills',
        description: 'Added dedicated support for Current Affairs design/explainer prompts (linked to Context Cards like ROAD and PLASTIC) and structured Studio Drills in the Question Bank, with 1-click quick filters right under the search bar.',
      },
      {
        type: 'feature',
        title: 'B.Des / M.Des Level & Stream Filtering',
        description: 'Filter questions by Level (B.Des, M.Des, UCEED, CEED) and Design Stream (Communication Design, Information Design, Animation Film, Ceramic & Glass, Product Design, and more).',
      },
      {
        type: 'improvement',
        title: 'Deliverables, Best Approach & Evaluation Criteria on Part B Cards',
        description: 'Part B studio cards now display expected deliverables ("Show"), what each prompt tests, step-by-step Best Approach strategies, dynamic Evaluation Criteria, and related PYQ references.',
      },
      {
        type: 'improvement',
        title: 'Faster, Smarter Question Bank Search',
        description: 'Search now matches across question prompts, topics, streams, PYQ tags, question IDs, and context cards with faster response times, instant page caching, and zero-lag practice toggling.',
      },
    ],
  },
  {
    version: 'v2.10.0',
    weekLabel: 'Question Bank & Search Overhaul',
    releaseDate: 'Sun 15 Nov 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Redesigned Question Bank Search & Instant Exam Switcher',
        description: 'A completely redesigned search header featuring a fast dropdown exam picker (All Exams, CEED, UCEED, NID DAT) with real-time question counts, live debounced search, keyboard shortcuts (/ to search, Esc to dismiss), and dynamic placeholder feedback that reflects your active filter results in real time.',
      },
      {
        type: 'feature',
        title: 'Clean Search Chips & Quick Topic Selections',
        description: 'Active filters now render as clean individual chips directly below the search bar with intuitive "+ Add filter" and "Clear all" actions. When browsing without filters, curated quick selections (Part B Studio, Drawing, Unattempted, Visual & Spatial) let you jump straight into focused study.',
      },
      {
        type: 'improvement',
        title: 'Domain Taxonomy Overhaul with Full Database Overlaps',
        description: 'Upgraded topic filtering across Visual & Spatial, Design Sensitivity, Analytical & Logic, Color & Typography, and Materials & Ergonomics using exhaustive tag overlaps. All 465+ CEED visual reasoning questions and 5,000+ question bank items are now fully discoverable.',
      },
      {
        type: 'improvement',
        title: 'Isolated Practice Tracking for Part A and Part B',
        description: 'Attempted and unattempted question counts are now strictly partitioned between Part A aptitude/objective questions and Part B creative sketch questions, ensuring your drawing practice records never mix with aptitude drills.',
      },
      {
        type: 'fix',
        title: 'Distraction-Free Question Cards & Sanitized Media',
        description: 'Removed duplicate decorative images and redundant banners from question cards across the question bank. Cards now present a clean, high-clarity reading experience focused strictly on question text and relevant technical diagrams.',
      },
      {
        type: 'improvement',
        title: 'Zero-Lag Browsing with In-Memory Caching & Page Prefetching',
        description: 'Integrated client-side query caching and intelligent background page prefetching. Toggling between pages, filters, and question types now responds in 0 milliseconds without re-fetching spinners.',
      },
    ],
  },
  {
    version: 'v2.9.0',
    weekLabel: 'Week 9 Update',
    releaseDate: 'Sun 15 Nov 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Instant Performance Analytics & Deep Telemetry',
        description: 'Performance Analytics now loads instantly with zero spinner delays. Your high-level scores and mock attempt summaries appear in milliseconds, with smooth animated skeleton loading and cached session storage. Deep cognitive stamina charts, pacing breakdowns, and section telemetry are now available on demand with dedicated "View Telemetry" controls.',
      },
      {
        type: 'fix',
        title: 'Evaluated Papers & Cohort Leaderboard Access Restored',
        description: 'Resolved the student evaluations viewing error. Candidates can now smoothly inspect all evaluated Part B mock papers, five-axis rubric scorecards (Critical Thinking, Ideation, Storytelling, Conceptualisation, Representation), mentor qualitative remarks, and cohort percentile ranks without interruption.',
      },
      {
        type: 'improvement',
        title: 'Strict Subjective Classification for Part B Questions',
        description: 'Streamlined the question bank and custom drill builder so that Part B creative and drawing prompts strictly fall into Subjective drawing upload mode, ensuring visual sketch prompts never get miscategorized as objective multiple choice.',
      },
      {
        type: 'improvement',
        title: 'Optimized Custom Practice Test Engine & Quotas',
        description: 'Custom practice tests now feature instant self-service quota tracking (up to 10 active drills for standard students, unlimited for Focus Batch) with instant cascade deletion of older attempts when clearing workspace space.',
      },
      {
        type: 'improvement',
        title: 'Sub-50ms Portal Responsiveness & Concurrency Hardening',
        description: 'Under-the-hood database optimization with cached authentication plans cuts latency by over 70% across all exam response saves, auto-saving, and prep tracker daily task check-offs during high-traffic mock testing hours.',
      },
    ],
  },
  {
    version: 'v2.8.0',
    weekLabel: 'Week 8 Update',
    releaseDate: 'Fri 30 Oct 2026',
    isLatest: false,
    items: [
      {
        type: 'improvement',
        title: 'High-resolution diagram options in test engine',
        description: 'Visual diagrams and sketches in MCQ and MSQ options now render in full clarity (up to 400×400 px) in an expanded layout, so fine lines, perspective details, and annotations are easy to inspect during timed exams and review.',
      },
      {
        type: 'improvement',
        title: 'Simplified test codes across portal',
        description: 'All mock test papers now feature streamlined reference codes (like FB-NID-01 and GEN-UCEED-02) across your dashboard cards and test engine header, making papers quick to identify and reference.',
      },
      {
        type: 'fix',
        title: 'Exact Part B marks alignment in review mode',
        description: 'Question allotted marks and maximum scores for Part B creative design questions now strictly reflect paper blueprints, with clean two-decimal score rounding across test reviews and performance metrics.',
      },
      {
        type: 'fix',
        title: 'Clean plain-text question readability',
        description: 'Sanitized question statements and options to remove raw formatting tags, providing clean, distraction-free reading across all practice papers.',
      },
    ],
  },
  {
    version: 'v2.7.0',
    weekLabel: 'Week 7 Update',
    releaseDate: 'Wed 28 Oct 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Part B Allotted Marks & Rubric Breakdown in Review Mode',
        description: 'Students can now review their question-by-question allotted marks for subjective Part B drawing questions directly inside test review mode. Detailed scorecards display mentor marks, five-axis rubric grading (Critical Thinking, Ideation, Storytelling, Conceptualisation, Representation), qualitative critique, and improvement pointers right alongside candidate sketch submissions.',
      },
      {
        type: 'improvement',
        title: 'Calibrated Mock Test Segregation (B.Des vs M.Des)',
        description: 'Automated candidate-level filtering ensures M.Des aspirants exclusively view specialized M.Des papers while B.Des candidates access undergraduate design aptitude simulations without cross-program clutter.',
      },
      {
        type: 'fix',
        title: 'Resilient 10-Minute Sketch Upload Buffer & Auto-Recovery',
        description: 'The post-exam 10-minute sketch upload window is now persisted across browser reloads, connection blips, and page refreshes, ensuring candidate sketch submissions and buffer countdowns are never lost.',
      },
      {
        type: 'improvement',
        title: 'Enhanced Question Palette in Review Mode',
        description: 'The question navigation palette now features dedicated visual status indicators for evaluated Part B questions, pending reviews, and color-coded Part A scoring for instant exam walkthroughs.',
      },
    ],
  },
  {
    version: 'v2.6.0',
    weekLabel: 'Week 6 Update',
    releaseDate: 'Mon 26 Oct 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Custom Practice Drills from Question Bank',
        description: 'You can now create personalized practice tests tailored to your weak areas directly from the question bank. Select curated presets like "GK Spree & Design Awareness", "Part A Speed Drill", or "Part B Creative Studio", or build your own custom combination.',
      },
      {
        type: 'feature',
        title: 'Dedicated "My Drills" Dashboard Workspace',
        description: 'Track and access all your personalized practice tests in one place using the new "⚡ My Drills" filter on your student dashboard.',
      },
      {
        type: 'improvement',
        title: 'Drill Quota & Self-Service Management',
        description: 'Keep up to 10 active practice tests at a time (unlimited for Focus Batch students). Delete completed drills anytime with a single tap to free up space for fresh workouts.',
      },
      {
        type: 'improvement',
        title: 'Instant Answer Autosave & Engine Performance',
        description: 'Optimized test engine responsiveness ensures seamless background autosave of answers, sketches, and smoother question transitions during timed practice.',
      },
    ],
  },
  {
    version: 'v2.5.0',
    weekLabel: 'Week 5 Update',
    releaseDate: 'Mon 19 Oct 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Exam pause & resume (up to 2 resumes)',
        description: 'Students can now pause timed practice exams and resume later (up to 2 resumes allowed). The exam timer, anti-malpractice detection, and questions are securely paused and persisted even if you close the browser.',
      },
      {
        type: 'feature',
        title: 'Interactive mark for review in test interface',
        description: 'Mark questions for review with instant palette sync (purple with green dot indicator for answered & marked questions) to navigate and revisit challenging problems with ease.',
      },
      {
        type: 'improvement',
        title: 'Distinct daily workouts on prep tracker',
        description: 'Enriched daily workout views with contextual observation themes, drawing difficulty levels, and specific milestone topics so every day on your 92-day roadmap is distinct and actionable.',
      },
      {
        type: 'improvement',
        title: 'Quick 1-week test expiry extension',
        description: 'Admins and mentors can now extend exam deadlines by 1 week, 2 weeks, or custom dates directly from test settings in a single click without opening the builder.',
      },
      {
        type: 'improvement',
        title: 'High-concurrency test engine & database speed',
        description: 'Optimized response upserts, attempt tracking, and composite database indexing to ensure flawless real-time performance for 5,000+ concurrent test takers.',
      },
    ],
  },
  {
    version: 'v2.4.0',
    weekLabel: 'Week 4 Update',
    releaseDate: 'Wed 23 Sep 2026',
    isLatest: false,
    items: [
      {
        type: 'feature',
        title: 'Multi-Exam Tracker Support',
        description: 'Easily switch between NID DAT (UG/PG), UCEED 2027, CEED 2027, and NIFT (UG/PG) with calibrated target exam countdowns and dedicated curriculum roadmaps.',
      },
      {
        type: 'feature',
        title: 'Task Counts on 92-Day Roadmap Grid',
        description: 'The 92-day roadmap calendar now displays exact daily task counts and completion badges (e.g. "3 tasks", "2/3 done") on each day cell.',
      },
      {
        type: 'feature',
        title: 'Quick "Today" Reset Button',
        description: 'Reset your daily workout strip view instantly to today\'s date with a single tap, no matter how far back or forward you navigate.',
      },
      {
        type: 'improvement',
        title: 'Streamlined Analytics & Error Ledger',
        description: 'Redesigned side panel with a responsive 2-column layout to prevent content clipping, boxiness, and horizontal overflow on all screen sizes.',
      },
      {
        type: 'fix',
        title: 'Session Persistence & Faster Loading',
        description: 'Fixed profile setup modal reappearing after browser refresh and sped up initial tracker calibration to sub-50ms via local caching.',
      },
    ],
  },
  {
    version: 'v2.3.0',
    weekLabel: 'Week 3 Update',
    releaseDate: 'Wed 16 Sep 2026',
    items: [
      {
        type: 'feature',
        title: 'Interactive Error Ledger',
        description: 'Track mistakes across Concept, Time, Clarity, and Care buckets with dedicated root-cause tags and remediation drills.',
      },
      {
        type: 'improvement',
        title: 'Daily Non-Negotiables Counter',
        description: 'Weekly tracker highlights your 4 core disciplines: Daily Drill (Mon-Sat), Critique (Thu), Full Mock (Sat), and Sunday Review.',
      },
      {
        type: 'fix',
        title: 'Automatic WhatsApp Contact Sync',
        description: 'Mandatory phone number collection with WhatsApp format validation to ensure seamless mentor critique deliveries.',
      },
    ],
  },
  {
    version: 'v2.2.0',
    weekLabel: 'Week 2 Update',
    releaseDate: 'Wed 09 Sep 2026',
    items: [
      {
        type: 'feature',
        title: 'Diagnostic Band Calibration',
        description: '6-axis baseline diagnostic evaluation (Foundation, Standard, Sharpening bands) with re-scoring benchmark set for Week 8.',
      },
      {
        type: 'improvement',
        title: 'Prelims Timing & Protocol Guidance',
        description: 'Calibrated 3-hour practice exam simulation timers with strict adherence to NID Admissions Handbook 2027-28 dates.',
      },
    ],
  },
  {
    version: 'v2.1.0',
    weekLabel: 'Week 1 Launch',
    releaseDate: 'Tue 01 Sep 2026',
    items: [
      {
        type: 'feature',
        title: '92-Day Studio & Strategy Curriculum',
        description: 'Official rollout of the Designforge Self-Study Outline Edition 02 operating system for all 2027 design aspirants.',
      },
      {
        type: 'feature',
        title: 'Class Notes & Lecture Artifacts',
        description: 'Comprehensive milestone study notes unlocked for verified candidates with step-by-step sketch guides and case studies.',
      },
    ],
  },
];

const STORAGE_KEY = 'df_portal_updates_last_read';
const CURRENT_VERSION = PORTAL_RELEASES[0]?.version || 'v2.4.0';

interface PortalWeeklyUpdatesModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PortalWeeklyUpdatesModal({ open, onOpenChange }: PortalWeeklyUpdatesModalProps) {
  useEffect(() => {
    if (open) {
      try {
        localStorage.setItem(STORAGE_KEY, CURRENT_VERSION);
      } catch (e) {
        // ignore local storage errors
      }
    }
  }, [open]);

  const getTypeBadge = (type: 'feature' | 'improvement' | 'fix') => {
    switch (type) {
      case 'feature':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-50 text-blue-700 border border-blue-200">
            <Rocket className="w-3 h-3 text-blue-600" />
            New Feature
          </span>
        );
      case 'improvement':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Zap className="w-3 h-3 text-emerald-600" />
            Improvement
          </span>
        );
      case 'fix':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-amber-700 border border-amber-200">
            <Wrench className="w-3 h-3 text-amber-600" />
            Fix
          </span>
        );
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto p-0 rounded-2xl bg-white border border-black/10 shadow-2xl">
        {/* Header Banner */}
        <div className="bg-gradient-to-br from-[#18181b] via-[#27272a] to-[#09090b] text-white p-6 sm:p-7 relative overflow-hidden">
          <div className="pointer-events-none absolute -right-6 -bottom-6 w-36 h-36 rounded-full bg-primary/30 blur-2xl" />
          <div className="relative z-10 flex items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/20 border border-primary/40 text-primary-foreground text-[10px] font-black tracking-wider uppercase">
                <Sparkles className="w-3 h-3 text-primary" />
                Portal Changelog
              </div>
              <DialogTitle className="text-xl sm:text-2xl font-black text-white tracking-tight">
                What's New in Designforge
              </DialogTitle>
              <DialogDescription className="text-xs text-white/70">
                Weekly updates, platform improvements, and new study tools rolled out to your portal.
              </DialogDescription>
            </div>
          </div>
        </div>

        {/* Content Body: Timeline */}
        <div className="p-6 sm:p-7 space-y-6">
          {PORTAL_RELEASES.map((release, releaseIdx) => (
            <div
              key={release.version}
              className={`relative pl-6 pb-6 ${
                releaseIdx !== PORTAL_RELEASES.length - 1 ? 'border-l-2 border-black/10' : ''
              }`}
            >
              {/* Timeline marker */}
              <div
                className={`absolute -left-[9px] top-0 w-4 h-4 rounded-full border-2 border-white flex items-center justify-center ${
                  release.isLatest ? 'bg-primary ring-4 ring-primary/20' : 'bg-black/30'
                }`}
              />

              {/* Release Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-[#1e293b]">
                    {release.weekLabel}
                  </h3>
                  <span className="text-[11px] font-bold text-foreground/50">
                    ({release.version})
                  </span>
                  {release.isLatest && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-primary/10 text-primary">
                      Latest Release
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 text-[11px] font-bold text-foreground/50">
                  <Calendar className="w-3.5 h-3.5 text-foreground/40" />
                  <span>{release.releaseDate}</span>
                </div>
              </div>

              {/* Release Items */}
              <div className="space-y-3 bg-[#f8fafc] p-4 rounded-xl border border-black/5">
                {release.items.map((item, itemIdx) => (
                  <div key={itemIdx} className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {getTypeBadge(item.type)}
                      <h4 className="text-xs font-black text-[#1e293b]">
                        {item.title}
                      </h4>
                    </div>
                    <p className="text-[12px] text-foreground/70 leading-relaxed pl-1">
                      {item.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-4 sm:p-5 bg-[#f8fafc] border-t border-black/5 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-foreground/60 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Updated weekly every Wednesday</span>
          </div>
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 text-xs font-bold bg-[#1e293b] hover:bg-black text-white"
          >
            Got it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Trigger button that shows an unread ping dot if there are unread updates.
 */
export function WeeklyUpdatesTriggerButton({ onClick }: { onClick: () => void }) {
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    try {
      const lastRead = localStorage.getItem(STORAGE_KEY);
      if (lastRead !== CURRENT_VERSION) {
        setHasUnread(true);
      }
    } catch (e) {
      setHasUnread(false);
    }
  }, []);

  const handleClick = () => {
    setHasUnread(false);
    onClick();
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleClick}
      className="h-9 gap-1.5 text-xs font-bold border-black/15 bg-white hover:bg-black/5 text-[#262626] shadow-2xs relative"
      title="View weekly portal updates and new features"
    >
      <Sparkles className="w-3.5 h-3.5 text-primary" />
      <span>What's New</span>
      {hasUnread && (
        <span className="flex h-2 w-2 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
        </span>
      )}
    </Button>
  );
}
