'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Avatar from '@mui/material/Avatar';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';
import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { useColorScheme } from '@mui/material/styles';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import HomeRoundedIcon from '@mui/icons-material/HomeRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import { billoGlassInsetSx, billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';
import { BilloWordmark } from './BilloWordmark';
import { BilloMotionProvider, BilloPageFade } from './MotionPrimitives';
import { OfflineBanner } from './OfflineBanner';
import { type ClientThemeMode, ThemeModeToggle } from './ThemeModeToggle';

const NAV_ITEMS = [
  { label: 'Home', href: '/dashboard', icon: <HomeRoundedIcon /> },
  { label: 'Groups', href: '/groups', icon: <GroupRoundedIcon /> },
  { label: 'Analytics', href: '/analytics', icon: <BarChartRoundedIcon /> },
  { label: 'Activity', href: '/activity', icon: <HistoryRoundedIcon /> },
  { label: 'Profile', href: '/profile', icon: <PersonRoundedIcon /> },
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'B';
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[parts.length - 1]!.slice(0, 1)}`.toUpperCase();
}

export function AppShell({
  user,
  initialThemeMode,
  children,
}: {
  user: { name: string; email: string };
  initialThemeMode: ClientThemeMode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { setMode } = useColorScheme();
  const syncedOnce = React.useRef(false);
  const [navigatingTo, setNavigatingTo] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!syncedOnce.current) {
      syncedOnce.current = true;
      setMode(initialThemeMode);
    }
  }, [initialThemeMode, setMode]);

  React.useEffect(() => {
    setNavigatingTo(null);
  }, [pathname]);

  React.useEffect(() => {
    function handleDocumentLinkClick(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) {
        return;
      }
      const rawHref = anchor.getAttribute('href');
      if (!rawHref || !rawHref.startsWith('/')) return;
      const targetPath = rawHref.split(/[?#]/)[0] || '/';
      if (targetPath !== pathname) {
        setNavigatingTo(targetPath);
      }
    }

    document.addEventListener('click', handleDocumentLinkClick, true);
    return () => document.removeEventListener('click', handleDocumentLinkClick, true);
  }, [pathname]);

  React.useEffect(() => {
    if (!navigatingTo) return;
    const timer = window.setTimeout(() => setNavigatingTo(null), 8000);
    return () => window.clearTimeout(timer);
  }, [navigatingTo]);

  const activeHref =
    NAV_ITEMS.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))?.href ??
    '/dashboard';

  function handleNavClick(targetHref: string) {
    if (pathname !== targetHref) {
      setNavigatingTo(targetHref);
    }
  }

  return (
    <BilloMotionProvider>
      <Box
        sx={{
          minHeight: '100dvh',
          display: 'flex',
          bgcolor: billoVars.color.surface.base,
          backgroundImage: billoVars.gradient.background,
          backgroundAttachment: 'fixed',
          color: billoVars.color.text.primary,
        }}
      >
      {navigatingTo ? (
        <LinearProgress
          aria-label="Loading page"
          sx={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 1400,
            height: 3,
          }}
        />
      ) : null}

      {/* Permanent sidebar on lg+ (256px) and rail on sm/md (88px) */}
      <Box
        component="aside"
        aria-label="Primary navigation"
        sx={{
          display: { xs: 'none', sm: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: { sm: 88, lg: 256 },
          flexShrink: 0,
          position: 'sticky',
          top: 0,
          height: '100dvh',
          borderRight: `1px solid ${billoVars.color.glass.border}`,
          bgcolor: billoVars.color.glass.fill,
          backdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
          WebkitBackdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
          boxShadow: `inset -1px 0 0 ${billoVars.color.glass.highlight}`,
          p: { sm: 1.5, lg: 2.5 },
          '@media (prefers-reduced-transparency: reduce)': {
            backdropFilter: 'none',
            WebkitBackdropFilter: 'none',
            bgcolor: billoVars.color.surface.raised,
          },
        }}
      >
        <Box>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: { sm: 'center', lg: 'flex-start' },
              px: { lg: 1 },
              py: 1,
              mb: 2,
            }}
          >
            <Link
              href="/dashboard"
              onClick={() => handleNavClick('/dashboard')}
              style={{ textDecoration: 'none' }}
              aria-label="Billo Home"
            >
              <Box sx={{ display: { sm: 'none', lg: 'block' } }}>
                <BilloWordmark size="md" />
              </Box>
              <Box
                sx={{
                  display: { sm: 'flex', lg: 'none' },
                  width: 36,
                  height: 36,
                  borderRadius: 2.5,
                  bgcolor: billoVars.color.primary.main,
                  color: billoVars.color.primary.on,
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontFamily: 'var(--font-bricolage), sans-serif',
                }}
              >
                b
              </Box>
            </Link>
          </Box>

          <List component="nav" sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, p: 0 }}>
            {NAV_ITEMS.map((item) => {
              const selected = activeHref === item.href;
              return (
                <ListItemButton
                  key={item.href}
                  component={Link}
                  href={item.href}
                  onClick={() => handleNavClick(item.href)}
                  selected={selected}
                  sx={{
                    minHeight: 48,
                    borderRadius: 3,
                    flexDirection: { sm: 'column', lg: 'row' },
                    justifyContent: { sm: 'center', lg: 'flex-start' },
                    px: { sm: 1, lg: 1.75 },
                    py: { sm: 1, lg: 1.25 },
                    gap: { sm: 0.25, lg: 1.5 },
                    color: selected ? billoVars.color.secondary.onContainer : billoVars.color.text.secondary,
                    bgcolor: selected ? billoVars.color.action.selected : 'transparent',
                    '&.Mui-selected': {
                      bgcolor: billoVars.color.action.selected,
                      color: billoVars.color.secondary.onContainer,
                    },
                    '&:hover': {
                      bgcolor: selected ? billoVars.color.action.selected : billoVars.color.action.hover,
                    },
                  }}
                >
                  <ListItemIcon
                    sx={{
                      minWidth: 0,
                      color: 'inherit',
                    }}
                  >
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={item.label}
                    primaryTypographyProps={{
                      variant: 'body2',
                      fontWeight: selected ? 600 : 500,
                      fontSize: { sm: '0.75rem', lg: '0.9375rem' },
                    }}
                    sx={{ m: 0 }}
                  />
                </ListItemButton>
              );
            })}
          </List>
        </Box>

        <Stack spacing={1.5} alignItems={{ sm: 'center', lg: 'stretch' }}>
          <Box sx={{ display: { sm: 'none', lg: 'block' } }}>
            <ThemeModeToggle variant="segmented" />
          </Box>
          <Box sx={{ display: { sm: 'block', lg: 'none' } }}>
            <ThemeModeToggle variant="icon" />
          </Box>

          <Box
            component={Link}
            href="/profile"
            onClick={() => handleNavClick('/profile')}
            sx={{
              ...billoGlassInsetSx,
              display: 'flex',
              alignItems: 'center',
              justifyContent: { sm: 'center', lg: 'flex-start' },
              gap: 1.5,
              p: { sm: 0.75, lg: 1.25 },
              borderRadius: 3,
              textDecoration: 'none',
              color: billoVars.color.text.primary,
              width: { sm: 'auto', lg: '100%' },
              '&:hover': {
                bgcolor: billoVars.color.action.hover,
              },
            }}
          >
            <Avatar
              sx={{
                width: 36,
                height: 36,
                bgcolor: billoVars.color.primary.container,
                color: billoVars.color.primary.onContainer,
                fontSize: '0.875rem',
                fontWeight: 700,
              }}
            >
              {getInitials(user.name)}
            </Avatar>
            <Box sx={{ display: { sm: 'none', lg: 'block' }, minWidth: 0 }}>
              <Typography variant="body2" fontWeight={600} noWrap>
                {user.name}
              </Typography>
              <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }} noWrap display="block">
                {user.email}
              </Typography>
            </Box>
          </Box>
        </Stack>
      </Box>

      {/* Main content column */}
      <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        {/* Mobile top glass bar (xs only) */}
        <Box
          component="header"
          sx={{
            display: { xs: 'flex', sm: 'none' },
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            zIndex: 1100,
            px: 2,
            py: 1.25,
            borderBottom: `1px solid ${billoVars.color.glass.border}`,
            bgcolor: billoVars.color.glass.fill,
            backdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
            WebkitBackdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
            boxShadow: `inset 0 -1px 0 ${billoVars.color.glass.highlight}, ${billoVars.shadow[1]}`,
            '@media (prefers-reduced-transparency: reduce)': {
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              bgcolor: billoVars.color.surface.raised,
            },
          }}
        >
          <Link
            href="/dashboard"
            onClick={() => handleNavClick('/dashboard')}
            style={{ textDecoration: 'none' }}
            aria-label="Billo Home"
          >
            <BilloWordmark size="sm" />
          </Link>
          <Stack direction="row" spacing={1} alignItems="center">
            <ThemeModeToggle variant="icon" />
            <Link href="/profile" onClick={() => handleNavClick('/profile')} aria-label="Profile">
              <Avatar
                sx={{
                  width: 36,
                  height: 36,
                  bgcolor: billoVars.color.primary.container,
                  color: billoVars.color.primary.onContainer,
                  fontSize: '0.875rem',
                  fontWeight: 700,
                }}
              >
                {getInitials(user.name)}
              </Avatar>
            </Link>
          </Stack>
        </Box>

        <Box
          component="main"
          sx={{
            flex: 1,
            width: '100%',
            maxWidth: { xs: '100%', lg: 1200, xl: 1440 },
            mx: 'auto',
            px: { xs: 2, sm: 3, lg: 4 },
            pt: { xs: 2.5, sm: 4 },
            pb: { xs: 14, sm: 5 },
          }}
        >
          <OfflineBanner />
          <BilloPageFade keyId={pathname}>{children}</BilloPageFade>
        </Box>

        {/* Mobile glass FAB surround (§9.2) */}
        <Box
          component={Link}
          href="/groups"
          onClick={() => handleNavClick('/groups')}
          aria-label="Quick add expense via groups"
          sx={{
            ...billoGlassSurfaceSx,
            display: { xs: 'inline-flex', sm: 'none' },
            position: 'fixed',
            right: 16,
            bottom: 82,
            zIndex: 1090,
            p: 0.75,
            borderRadius: 999,
            textDecoration: 'none',
          }}
        >
          <Box
            sx={{
              width: 48,
              height: 48,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              bgcolor: billoVars.color.primary.main,
              color: billoVars.color.primary.on,
            }}
          >
            <AddRoundedIcon />
          </Box>
        </Box>

        {/* Mobile bottom navigation (xs only) */}
        <Paper
          component="nav"
          aria-label="Mobile navigation"
          elevation={0}
          sx={{
            display: { xs: 'block', sm: 'none' },
            position: 'fixed',
            bottom: 0,
            left: 0,
            right: 0,
            zIndex: 1100,
            borderRadius: 0,
            borderTop: `1px solid ${billoVars.color.glass.border}`,
            bgcolor: billoVars.color.glass.fill,
            backdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
            WebkitBackdropFilter: `blur(${billoVars.effect.glass.blur}) saturate(185%)`,
            boxShadow: `inset 0 1px 0 ${billoVars.color.glass.highlight}, ${billoVars.shadow[2]}`,
            '@media (prefers-reduced-transparency: reduce)': {
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              bgcolor: billoVars.color.surface.raised,
            },
          }}
        >
          <BottomNavigation
            showLabels
            value={activeHref}
            sx={{
              bgcolor: 'transparent',
              height: 68,
            }}
          >
            {NAV_ITEMS.map((item) => (
              <BottomNavigationAction
                key={item.href}
                component={Link}
                href={item.href}
                onClick={() => handleNavClick(item.href)}
                value={item.href}
                label={item.label}
                icon={item.icon}
                sx={{
                  minWidth: 44,
                  minHeight: 44,
                  color: billoVars.color.text.secondary,
                  '&.Mui-selected': {
                    color: billoVars.color.primary.main,
                  },
                }}
              />
            ))}
          </BottomNavigation>
        </Paper>
      </Box>
      </Box>
    </BilloMotionProvider>
  );
}
