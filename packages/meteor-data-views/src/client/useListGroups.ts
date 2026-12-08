import { useEffect, useRef, useState } from 'react';
import { Meteor } from 'meteor/meteor';
import type { ModelDef } from '../shared/model';
import { groupsMethodName, type Domain } from '../shared/query';
import type { GroupPage } from '../shared/groups';

export interface ListGroupsState extends GroupPage {
  loading: boolean;
  error: Meteor.Error | Error | null;
}

/** Loads the groups (key and record count) for one group-by level. */
export function useListGroups(
  model: ModelDef,
  {
    domain = [],
    groupBy,
    limit = 80,
    refreshKey,
  }: { domain?: Domain; groupBy: string; limit?: number; refreshKey?: unknown },
): ListGroupsState {
  const key = JSON.stringify([domain, groupBy, limit]);
  const [state, setState] = useState<ListGroupsState>({ groups: [], totalGroups: 0, loading: true, error: null });
  const requestId = useRef(0);

  useEffect(() => {
    const id = ++requestId.current;
    setState((s) => ({ ...s, loading: true }));
    Meteor.callAsync(groupsMethodName(model), { domain, groupBy, limit })
      .then((page: GroupPage) => {
        if (id === requestId.current) setState({ ...page, loading: false, error: null });
      })
      .catch((error: Meteor.Error | Error) => {
        if (id === requestId.current) setState({ groups: [], totalGroups: 0, loading: false, error });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model.name, key, refreshKey]);

  return state;
}
