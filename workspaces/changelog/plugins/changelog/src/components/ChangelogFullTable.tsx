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

import { useMemo } from 'react';
import { MarkdownContent } from '@backstage/core-components';
import {
  Cell,
  ColumnConfig,
  Table,
  TableItem,
  Text,
  useTable,
} from '@backstage/ui';
import { ChangelogProps } from '../util/types';
import styles from './ChangelogTable.module.css';

type Row = TableItem & ChangelogProps;

export const ChangelogFullTable = ({
  changelogInfos,
}: {
  changelogInfos: ChangelogProps[];
}) => {
  const rows: Row[] = useMemo(
    () => changelogInfos.map(info => ({ ...info, id: info.versionNumber })),
    [changelogInfos],
  );

  const columnConfig: ColumnConfig<Row>[] = useMemo(() => {
    const actionNames: string[] = [];
    for (const info of changelogInfos) {
      for (const action of info.actions) {
        if (!actionNames.includes(action.name)) {
          actionNames.push(action.name);
        }
      }
    }
    return [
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
      ...actionNames.map(name => ({
        id: `action-${name}`,
        label: name,
        cell: (row: Row) => {
          const action = row.actions.find(a => a.name === name);
          return (
            <Cell>
              {action !== undefined && (
                <MarkdownContent content={action.content} />
              )}
            </Cell>
          );
        },
      })),
    ];
  }, [changelogInfos]);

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
