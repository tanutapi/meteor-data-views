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
    <div className={`uin-control-panel${className ? ` ${className}` : ''}`}>
      <div className="uin-control-panel-main">
        <div className="uin-control-panel-left">
          <div className="uin-control-panel-title">{title}</div>
          {actions && <div className="uin-control-panel-actions">{actions}</div>}
        </div>
        <div className="uin-control-panel-search">{search}</div>
        <div className="uin-control-panel-right">{pager}</div>
      </div>
    </div>
  );
}
