import { useRef } from 'react';
import { DashboardPage, type DashboardPageProps, type DashboardScrollPosition } from '../features/dashboard/DashboardPage';
import { ProfileSetupPage, type ProfileSetupPageProps } from '../features/setup/ProfileSetupPage';
import { LoadingScreen } from '../shared/ui/LoadingScreen';
import type { BootstrapRoute } from '../features/setup/setupRouting';

type AppViewProps = {
  isInitialLoading: boolean;
  isHydrated: boolean;
  bootstrapRoute: BootstrapRoute;
  dashboard: DashboardPageProps;
  setup: ProfileSetupPageProps;
};

export function AppView({ isInitialLoading, isHydrated, bootstrapRoute, dashboard, setup }: AppViewProps) {
  const dashboardScroll = useRef<DashboardScrollPosition | null>(null);
  if (isInitialLoading || !isHydrated || bootstrapRoute === 'Loading') {
    return <LoadingScreen />;
  }

  return bootstrapRoute === 'Dashboard' ? <DashboardPage {...dashboard} scrollMemory={dashboardScroll} /> : <ProfileSetupPage {...setup} />;
}
