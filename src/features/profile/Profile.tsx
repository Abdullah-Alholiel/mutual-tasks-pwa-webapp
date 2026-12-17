import { StreakCalendar } from './components/StreakCalendar';
import { motion } from 'framer-motion';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Trophy, Target, Zap, TrendingUp, LogOut } from 'lucide-react';
import { InlineLoader } from '@/components/ui/loader';
import { useNavigate } from 'react-router-dom';
import { toast } from '@/components/ui/sonner';
import { useIsMobile } from '@/hooks/use-mobile';
import { useAuth } from '@/features/auth/useAuth';
import { useCurrentUser, useCurrentUserStats } from '../auth/useCurrentUser';
import { useUserProjectsWithStats } from '@/features/projects/hooks/useProjects';
import { useMemo, useEffect, useState } from 'react';
import { useDocumentLocale } from '@/hooks/useDocumentLocale';
import { useQueryClient } from '@tanstack/react-query';
import { calculateLevel } from '@/lib/users/userStatsUtils';
import { getIconByName } from '@/lib/projects/projectIcons';
import { adjustColorOpacity } from '@/lib/colorUtils';
import { DEFAULT_PROJECT_COLOR } from '@/constants/projectColors';
import { LogoutConfirmationDialog } from '@/components/LogoutConfirmationDialog';
import { Download, LifeBuoy } from 'lucide-react';
import { getSessionToken } from '@/lib/auth/sessionStorage';
import { SUPPORT_EMAIL } from '@/features/pages/legalContent';
import { downloadMyData, type ExportUiState } from '@/lib/users/exportUserData';

interface ProfileProps {
  isInternalSlide?: boolean;
  isActive?: boolean;
}

const Profile = ({ isInternalSlide: _isInternalSlide, isActive: _isActive = true }: ProfileProps) => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { logout } = useAuth();
  const queryClient = useQueryClient();
  const { data: currentUser } = useCurrentUser();
  const { data: userStats } = useCurrentUserStats();
  const { data: userProjects = [] } = useUserProjectsWithStats();

  // Logout confirmation dialog state
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Your-data card (D-082 PDPL export) — EN/AR like Premium.tsx, dir while
  // mounted. Run 58 (PR #62 reviewer finding 2): the cleanup used to
  // hardcode dir='ltr'; it now goes through the one locale owner.
  const [isAr, setIsAr] = useState(false);
  useDocumentLocale(isAr);
  useEffect(() => {
    setIsAr((navigator.language || '').toLowerCase().startsWith('ar'));
  }, []);

  const [exportState, setExportState] = useState<ExportUiState>({ s: 'idle' });

  const openSupport = () => {
    window.location.href = 'mailto:' + SUPPORT_EMAIL + '?subject=' +
      encodeURIComponent(isAr ? 'طلب حذف الحساب' : 'Momentum account deletion request');
  };

  const handleExport = async () => {
    if (exportState.s === 'loading') return;
    const token = getSessionToken();
    if (!token) {
      setExportState({ s: 'error', retryable: false });
      return;
    }
    setExportState({ s: 'loading' });
    const result = await downloadMyData(token);
    if (result.ok) {
      setExportState({ s: 'done', fileName: result.fileName, count: result.count });
    } else {
      setExportState({ s: 'error', retryable: result.retryable });
    }
  };

  // Force refresh stats when profile page loads (only once)
  useEffect(() => {
    if (currentUser?.id) {
      // Invalidate and refetch stats to ensure they're up-to-date
      queryClient.invalidateQueries({ queryKey: ['user', 'current', 'stats', currentUser.id] });
      queryClient.invalidateQueries({ queryKey: ['projects', 'with-stats', currentUser.id] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id]); // Only run when user ID changes

  // Sort projects alphabetically
  const sortedProjects = useMemo(() => {
    return [...userProjects].sort((a, b) => a.name.localeCompare(b.name));
  }, [userProjects]);

  // Calculate overall total score from user stats
  const overallTotalScore = userStats?.totalscore || 0;

  // Calculate user level using realistic leveling formula
  const userLevel = useMemo(() => calculateLevel(overallTotalScore), [overallTotalScore]);

  /**
   * Shows the logout confirmation dialog
   */
  const handleLogout = () => {
    setShowLogoutDialog(true);
  };

  /**
   * Performs the actual logout action after user confirms
   */
  const performLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout();
      toast.success('Logged out successfully', {
        description: 'See you soon!'
      });
    } catch (error) {
      toast.error('Failed to log out');
    } finally {
      setIsLoggingOut(false);
    }
  };

  const stats = [
    {
      icon: Trophy,
      label: 'Overall Score',
      value: overallTotalScore,
      color: 'text-accent',
      bgColor: 'bg-accent/10'
    },
    {
      icon: Target,
      label: 'Completed',
      value: userStats?.totalCompletedTasks || 0,
      color: 'text-success',
      bgColor: 'bg-success/10'
    },
    {
      icon: Zap,
      label: 'Current Streak',
      value: userStats?.currentStreak || 0,
      color: 'text-primary',
      bgColor: 'bg-primary/10'
    },
    {
      icon: TrendingUp,
      label: 'Best Streak',
      value: userStats?.longestStreak || 0,
      color: 'text-foreground',
      bgColor: 'bg-muted'
    }
  ];

  if (!currentUser) {
    return (
      <InlineLoader text="Loading profile..." />
    );
  }

  return (
    <div className="space-y-8 animate-fade-in max-w-4xl mx-auto w-full">
      {/* Profile Header */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <Card className="p-6">
          <div className="flex items-center gap-6">
            <Avatar className="w-24 h-24 ring-4 ring-border shrink-0">
              <AvatarImage src={currentUser.avatar} alt={currentUser.name} />
              <AvatarFallback className="text-2xl font-bold">
                {currentUser.name.split(' ').map(n => n.charAt(0)).join('').slice(0, 2)}
              </AvatarFallback>
            </Avatar>

            <div className="flex-1 space-y-3">
              <div>
                <h1 className="text-2xl md:text-3xl font-bold text-foreground">{currentUser.name}</h1>
                <p className="text-muted-foreground text-sm md:text-base font-medium">{currentUser.handle}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="px-3 py-1.5 rounded-full border-border bg-background">
                  <Trophy className="w-4 h-4 mr-1.5 text-accent" />
                  <span className="font-semibold text-foreground">Level {userLevel}</span>
                </Badge>
                <Badge variant="outline" className="px-3 py-1.5 rounded-full border-border bg-background">
                  <Target className="w-4 h-4 mr-1.5 text-primary" />
                  <span className="font-semibold text-foreground">{sortedProjects.length} Active Projects</span>
                </Badge>
              </div>
            </div>
          </div>
        </Card>
      </motion.div>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, index) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.1 }}
          >
            <Card className="p-5 h-full flex flex-col justify-center border-border/40 hover:border-border/80 transition-colors">
              <div className="flex flex-col items-center sm:items-start sm:flex-row sm:items-center gap-3">
                <div className={`w-11 h-11 rounded-xl ${stat.bgColor} flex items-center justify-center shrink-0`}>
                  <stat.icon className={`w-6 h-6 ${stat.color}`} />
                </div>
                <div className="text-center sm:text-left">
                  <div className="text-2xl font-bold tracking-tight">{stat.value}</div>
                  <div className="text-[10px] uppercase tracking-wider font-medium text-muted-foreground/80">{stat.label}</div>
                </div>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Streak Calendar */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.4 }}
      >
        <StreakCalendar />
      </motion.div>

      {/* Active Projects */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.5 }}
      >
        <Card className="p-4 md:p-6">
          <div className="flex items-center gap-2 mb-6">
            <Target className="w-5 h-5 text-primary" />
            <h3 className="text-lg md:text-xl font-bold">Active Projects</h3>
          </div>
          <div className="space-y-3">
            {sortedProjects.map((project) => {
              const Icon = getIconByName(project.icon || 'Target');

              return (
                <div
                  key={project.id}
                  className="flex items-center gap-4 p-3 md:p-4 rounded-xl hover:bg-muted/30 transition-all cursor-pointer border border-border/40 group"
                  onClick={() => navigate(`/projects/${project.id}`)}
                >
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0 shadow-sm"
                    style={{ backgroundColor: adjustColorOpacity(project.color || DEFAULT_PROJECT_COLOR, 0.1) }}
                  >
                    <Icon className="w-5 h-5" style={{ color: project.color || DEFAULT_PROJECT_COLOR }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold truncate text-foreground text-sm group-hover:text-primary transition-colors">{project.name}</div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <div className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground/60">
                        {project.completedTasks || 0}/{project.totalTasks || 0} tasks
                      </div>
                      <div className="h-0.5 w-0.5 rounded-full bg-muted-foreground/30" />
                      <div className="text-[10px] font-bold text-primary/80">
                        {project.progress || 0}%
                      </div>
                    </div>
                  </div>
                  {/* Minimal Sparkline-like progress */}
                  <div className="shrink-0 w-16">
                    <div className="w-full bg-muted/40 rounded-full h-1 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${project.progress || 0}%` }}
                        className="h-full rounded-full"
                        style={{ backgroundColor: project.color || DEFAULT_PROJECT_COLOR }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </motion.div>

      {/* Your data (D-082 PDPL): export + deletion path. Plain Card — first
          paint must NOT depend on a JS animation (L0 lesson). */}
      <Card className="p-4 md:p-6">
        <DataSection
          isAr={isAr}
          exportState={exportState}
          onExport={handleExport}
          onSupport={openSupport}
        />
      </Card>

      {/* Logout Button - Mobile Only */}
      {isMobile && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="pb-8"
        >
          <Button
            onClick={handleLogout}
            variant="destructive"
            className="w-full text-base font-bold"
            size="lg"
          >
            <LogOut className="w-5 h-5 mr-2" />
            Log out
          </Button>
        </motion.div>
      )}

      {/* Logout Confirmation Dialog */}
      <LogoutConfirmationDialog
        open={showLogoutDialog}
        onOpenChange={setShowLogoutDialog}
        onConfirm={performLogout}
        isLoading={isLoggingOut}
      />
    </div>
  );
};

/**
 * Your-data card (D-082 PDPL): "Export my data" JSON download of the
 * signed-in user's own rows only, plus the deletion-via-support note the
 * privacy policy promises (legalContent.ts "Data retention and deletion").
 * UX states: idle / loading / done / error(retryable) / error(session).
 * Copy standard: failures say what happened + why + what to do next, EN+AR.
 */
const DATA_STR = {
  en: {
    label: 'Your data',
    title: 'Export or delete your data',
    body: 'Download a copy of everything Momentum keeps about you — your account, projects, tasks, completions, notifications, friends and AI usage. Only your own data is included.',
    export: 'Export my data',
    exporting: 'Preparing download…',
    done: (fileName: string) => `Downloaded ${fileName}. It contains only your own data.`,
    errTemporary: 'The download did not go through. Check your connection, then try again in a minute — if it keeps failing, it is likely a temporary problem on our side.',
    errSession: 'Your session may have expired. Sign in again and try once more.',
    retry: 'Try again',
    deleteTitle: 'Delete your account',
    deleteBody: 'Deleting your account removes your data. Email us from your sign-in address and we will handle it — shared projects you take part in stay with their owners unless you ask us to remove them too.',
    support: 'Email support',
  },
  ar: {
    label: 'بياناتك',
    title: 'تصدير بياناتك أو حذفها',
    body: 'نزّل نسخة من كل ما يحفظه «مومنتم» عنك: حسابك، ومشاريعك، ومهامك، وإنجازاتك، وإشعاراتك، وصداقاتك، واستخدامك للذكاء الاصطناعي. لا تُضمَّن إلا بياناتك الخاصة.',
    export: 'تصدير بياناتي',
    exporting: 'جارٍ تجهيز التنزيل…',
    done: (fileName: string) => `تم تنزيل ${fileName}. لا يحتوي إلا على بياناتك الخاصة.`,
    errTemporary: 'لم يكتمل التنزيل. تحقق من اتصالك ثم حاول مرة أخرى بعد دقيقة — إن استمرت المشكلة فالغالب أنها مشكلة مؤقتة لدينا.',
    errSession: 'قد تكون جلستك منتهية. سجّل الدخول من جديد وحاول مرة أخرى.',
    retry: 'إعادة المحاولة',
    deleteTitle: 'حذف حسابك',
    deleteBody: 'حذف الحساب يحذف بياناتك. راسلنا من عنوان بريدك الذي تسجل به وسننفذ الطلب — تبقى المشاريع المشتركة التي تشارك فيها مع أصحابها ما لم تطلب إزالتها أيضاً.',
    support: 'مراسلة الدعم',
  },
} as const;

function DataSection(props: {
  isAr: boolean;
  exportState: ExportUiState;
  onExport: () => void;
  onSupport: () => void;
}) {
  const { isAr, exportState, onExport, onSupport } = props;
  const t = isAr ? DATA_STR.ar : DATA_STR.en;
  const busy = exportState.s === 'loading';

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Download className="w-5 h-5 text-primary" />
        <h3 className="text-lg md:text-xl font-bold">{t.title}</h3>
      </div>
      <div className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground/60">
        {t.label}
      </div>
      <p className="text-sm text-muted-foreground">{t.body}</p>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onClick={onExport}
          disabled={busy}
          variant="outline"
          className="font-semibold"
        >
          {busy ? (
            <InlineLoader size={16} />
          ) : (
            <Download className="w-4 h-4 mr-2" />
          )}
          {busy ? t.exporting : t.export}
        </Button>
      </div>

      {exportState.s === 'done' && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {t.done(exportState.fileName)}
        </p>
      )}
      {exportState.s === 'error' && (
        <div role="status" className="space-y-2">
          <p className="text-sm text-destructive">
            {exportState.retryable ? t.errTemporary : t.errSession}
          </p>
          {exportState.retryable && (
            <Button onClick={onExport} variant="ghost" className="h-11 px-4 text-sm underline">
              {t.retry}
            </Button>
          )}
        </div>
      )}

      <div className="pt-2 border-t border-border/40">
        <div className="flex items-center gap-2 mb-1.5">
          <LifeBuoy className="w-4 h-4 text-muted-foreground" />
          <h4 className="text-sm font-semibold">{t.deleteTitle}</h4>
        </div>
        <p className="text-sm text-muted-foreground mb-2.5">{t.deleteBody}</p>
        <button
          type="button"
          onClick={onSupport}
          className="text-sm font-medium text-primary underline underline-offset-2 hover:opacity-80"
        >
          {t.support}
        </button>
      </div>
    </div>
  );
}

export default Profile;
