import React from 'react';

export interface ControlPanelProps {
  /** Breadcrumb / view title, e.g. "Contacts". */
  title: React.ReactNode;
  /** Buttons on the left under the title, e.g. "New". */
  actions?: React.ReactNode;
  /** Usually a <SearchView>. */
  search?: React.ReactNode;
  /** Usually a <Pager>. */
  pager?: React.ReactNode;
  className?: string;
}

/** Odoo's control panel: title and actions left, search in the middle, pager right. */
export function ControlPanel({ title, actions, search, pager, className }: ControlPanelProps) {
  return (
    <div className={`mdv-control-panel${className ? ` ${className}` : ''}`}>
      <div className="mdv-control-panel-main">
        <div className="mdv-control-panel-left">
          <div className="mdv-control-panel-title">{title}</div>
          {actions && <div className="mdv-control-panel-actions">{actions}</div>}
        </div>
        <div className="mdv-control-panel-search">{search}</div>
        <div className="mdv-control-panel-right">{pager}</div>
      </div>
    </div>
  );
}
