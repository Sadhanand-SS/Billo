'use client';

import * as React from 'react';
import Alert from '@mui/material/Alert';
import Collapse from '@mui/material/Collapse';
import WifiOffRoundedIcon from '@mui/icons-material/WifiOffRounded';

function subscribe(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getSnapshot() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

function getServerSnapshot() {
  return true;
}

export function OfflineBanner() {
  const isOnline = React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <Collapse in={!isOnline}>
      <Alert
        severity="warning"
        icon={<WifiOffRoundedIcon fontSize="small" />}
        sx={{ mb: 2.5, borderRadius: 2.5 }}
      >
        You&apos;re offline. Financial changes are disabled until connection returns.
      </Alert>
    </Collapse>
  );
}
