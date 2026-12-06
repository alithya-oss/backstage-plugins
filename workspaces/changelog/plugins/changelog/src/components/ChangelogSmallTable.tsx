/*
 * Copyright 2023 RSC-Labs, https://rsoftcon.com/
 *
 * Licensed under the Mozilla Public License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.mozilla.org/en-US/MPL/2.0/
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { ElementType, useMemo } from 'react';
import { MarkdownContent } from '@backstage/core-components';
import {
  Button,
  Cell,
  ColumnConfig,
  Dialog,
  DialogBody,
  DialogTrigger,
  Table,
  TableItem,
  Text,
  useTable,
} from '@backstage/ui';
import { ChangelogAction, ChangelogProps } from '../util/types';
import styles from './ChangelogTable.module.css';

type Row = TableItem & ChangelogProps;

const ActionCounter = ({
  actionName,
  counter,
  Icon,
}: {
  actionName: string;
  counter: number;
  Icon?: ElementType;
}) => {
  return (
    <div className={styles.counter}>
      {Icon && <Icon />}
      <Text variant="body-medium">
        {counter} {actionName}
      </Text>
    </div>
  );
};

const ChangelogActionsCounters = ({
  changelogActions,
}: {
  changelogActions: ChangelogAction[];
}) => {
  return (
    <>
      {changelogActions.map(changelogAction => {
        if (changelogAction.counter) {
          return (
            <ActionCounter
              actionName={changelogAction.name}
              counter={changelogAction.counter}
              key={changelogAction.name}
              Icon={changelogAction.icon}
            />
          );
        }
        return null;
      })}
    </>
  );
};

const SeeChangesButton = ({ contentMd }: { contentMd: string }) => (
  <DialogTrigger>
    <Button variant="primary">See changes</Button>
    <Dialog>
      <DialogBody>
        <MarkdownContent content={contentMd} />
      </DialogBody>
    </Dialog>
  </DialogTrigger>
);

const columnConfig: ColumnConfig<Row>[] = [
  {
    id: 'version',
    label: 'Version',
    isRowHeader: true,
    cell: row => (
      <Cell>
        <MarkdownContent content={row.versionNumber} />
      </Cell>
    ),
  },
  {
    id: 'actions',
    label: 'Actions',
    cell: row => (
      <Cell>
        <ChangelogActionsCounters changelogActions={row.actions} />
      </Cell>
    ),
  },
  {
    id: 'changes',
    label: 'Changes',
    cell: row => (
      <Cell>
        {row.versionContent && (
          <SeeChangesButton contentMd={row.versionContent} />
        )}
      </Cell>
    ),
  },
];

export const ChangelogSmallTable = ({
  changelogInfos,
}: {
  changelogInfos: ChangelogProps[];
}) => {
  const rows: Row[] = useMemo(
    () => changelogInfos.map(info => ({ ...info, id: info.versionNumber })),
    [changelogInfos],
  );

  const { tableProps } = useTable<Row>({
    mode: 'complete',
    data: rows,
    paginationOptions: { pageSize: 5 },
  });

  return (
    <div className={styles.root}>
      <Text variant="title-small" as="h3">
        Changelog
      </Text>
      <Table columnConfig={columnConfig} {...tableProps} />
    </div>
  );
};
