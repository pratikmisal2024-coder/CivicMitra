/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { AdminConsole } from './components/admin/AdminConsole';
import { PortalSwitcherBar, ToastStack } from './components/CommonUI';
import { OperatorConsole } from './components/operator/OperatorConsole';
import { ResidentShell } from './components/resident/ResidentShell';
import { CivicProvider, useCivic } from './context/CivicContext';

const CivicWorkspace: React.FC = () => {
  const { portal } = useCivic();

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <PortalSwitcherBar />
      <div className="flex-1">
        {portal === 'resident' && <ResidentShell />}
        {portal === 'operator' && <OperatorConsole />}
        {portal === 'admin' && <AdminConsole />}
      </div>
      <ToastStack />
    </div>
  );
};

export default function App() {
  return (
    <CivicProvider>
      <CivicWorkspace />
    </CivicProvider>
  );
}
