/**
 * In-memory mock DynamoDB Document Client.
 * Stores items in Map<PK, Map<SK, Item>> and handles
 * GetCommand, PutCommand, DeleteCommand, QueryCommand, BatchWriteCommand.
 */
import {
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { buildSeedItems } from "./seed-data";

type Item = Record<string, unknown>;

// PK → SK → Item
type Store = Map<string, Map<string, Item>>;

function createStore(): Store {
  const store: Store = new Map();
  for (const item of buildSeedItems()) {
    const pk = item.PK as string;
    const sk = item.SK as string;
    if (!store.has(pk)) store.set(pk, new Map());
    store.get(pk)!.set(sk, { ...item });
  }
  return store;
}

let store: Store | null = null;

function getStore(): Store {
  if (!store) store = createStore();
  return store;
}

// ── Helpers ──────────────────────────────────────────────

function allItems(): Item[] {
  const result: Item[] = [];
  for (const skMap of getStore().values()) {
    for (const item of skMap.values()) {
      result.push(item);
    }
  }
  return result;
}

function handleGet(cmd: GetCommand): { Item?: Item } {
  const input = cmd.input;
  const pk = input.Key?.PK as string;
  const sk = input.Key?.SK as string;
  const item = getStore().get(pk)?.get(sk);
  return { Item: item ? { ...item } : undefined };
}

function handlePut(cmd: PutCommand): Record<string, never> {
  const input = cmd.input;
  const item = input.Item as Item;
  const pk = item.PK as string;
  const sk = item.SK as string;
  const s = getStore();
  if (!s.has(pk)) s.set(pk, new Map());
  // Remove undefined values (matches DynamoDB marshallOptions.removeUndefinedValues)
  const cleaned: Item = {};
  for (const [k, v] of Object.entries(item)) {
    if (v !== undefined) cleaned[k] = v;
  }
  s.get(pk)!.set(sk, cleaned);
  return {};
}

function handleDelete(cmd: DeleteCommand): Record<string, never> {
  const input = cmd.input;
  const pk = input.Key?.PK as string;
  const sk = input.Key?.SK as string;
  getStore().get(pk)?.delete(sk);
  return {};
}

function handleQuery(cmd: QueryCommand): {
  Items?: Item[];
  Count?: number;
  ScannedCount?: number;
  LastEvaluatedKey?: Record<string, unknown>;
} {
  const input = cmd.input;
  const isGSI = !!input.IndexName;
  const values = input.ExpressionAttributeValues ?? {};
  const expression = input.KeyConditionExpression ?? "";

  let matched: Item[];

  if (isGSI) {
    // GSI1 query: scan all items for GSI1PK match
    const gsiPK = values[":pk"] as string;
    matched = allItems().filter((item) => item.GSI1PK === gsiPK);
    // Sort by GSI1SK
    matched.sort((a, b) => {
      const sa = (a.GSI1SK as string) ?? "";
      const sb = (b.GSI1SK as string) ?? "";
      return sa.localeCompare(sb);
    });
  } else {
    // Primary key query
    const pk = values[":pk"] as string;
    const skMap = getStore().get(pk);
    if (!skMap) {
      return input.Select === "COUNT"
        ? { Count: 0, ScannedCount: 0 }
        : { Items: [], Count: 0, ScannedCount: 0 };
    }

    // Check for begins_with on SK
    const beginsWithMatch = expression.match(/begins_with\s*\(\s*SK\s*,\s*(\S+)\s*\)/);
    const skPrefix = beginsWithMatch ? (values[beginsWithMatch[1]] as string) : undefined;

    matched = [];
    for (const [sk, item] of skMap.entries()) {
      if (skPrefix) {
        if (sk.startsWith(skPrefix)) matched.push(item);
      } else {
        matched.push(item);
      }
    }
    // Sort by SK
    matched.sort((a, b) => {
      const sa = (a.SK as string) ?? "";
      const sb = (b.SK as string) ?? "";
      return sa.localeCompare(sb);
    });
  }

  // ScanIndexForward: false → reverse order
  if (input.ScanIndexForward === false) {
    matched.reverse();
  }

  // SELECT COUNT
  if (input.Select === "COUNT") {
    return { Count: matched.length, ScannedCount: matched.length };
  }

  // Pagination: ExclusiveStartKey + Limit
  let startIdx = 0;
  if (input.ExclusiveStartKey) {
    const startPK = input.ExclusiveStartKey.PK as string | undefined;
    const startSK = input.ExclusiveStartKey.SK as string | undefined;
    const startGSI1PK = input.ExclusiveStartKey.GSI1PK as string | undefined;
    const startGSI1SK = input.ExclusiveStartKey.GSI1SK as string | undefined;

    for (let i = 0; i < matched.length; i++) {
      const item = matched[i];
      if (isGSI) {
        if (item.GSI1PK === startGSI1PK && item.GSI1SK === startGSI1SK &&
            item.PK === startPK && item.SK === startSK) {
          startIdx = i + 1;
          break;
        }
      } else {
        if (item.PK === startPK && item.SK === startSK) {
          startIdx = i + 1;
          break;
        }
      }
    }
  }

  const sliced = input.Limit
    ? matched.slice(startIdx, startIdx + input.Limit)
    : matched.slice(startIdx);

  let lastEvaluatedKey: Record<string, unknown> | undefined;
  if (input.Limit && startIdx + input.Limit < matched.length) {
    const lastItem = sliced[sliced.length - 1];
    lastEvaluatedKey = {
      PK: lastItem.PK,
      SK: lastItem.SK,
      ...(isGSI ? { GSI1PK: lastItem.GSI1PK, GSI1SK: lastItem.GSI1SK } : {}),
    };
  }

  return {
    Items: sliced.map((item) => ({ ...item })),
    Count: sliced.length,
    ScannedCount: sliced.length,
    ...(lastEvaluatedKey ? { LastEvaluatedKey: lastEvaluatedKey } : {}),
  };
}

function handleBatchWrite(cmd: BatchWriteCommand): Record<string, never> {
  const input = cmd.input;
  const requestItems = input.RequestItems ?? {};
  for (const requests of Object.values(requestItems)) {
    if (!requests) continue;
    for (const req of requests) {
      if (req.DeleteRequest?.Key) {
        const pk = req.DeleteRequest.Key.PK as string;
        const sk = req.DeleteRequest.Key.SK as string;
        getStore().get(pk)?.delete(sk);
      }
      if (req.PutRequest?.Item) {
        const item = req.PutRequest.Item as Item;
        const pk = item.PK as string;
        const sk = item.SK as string;
        const s = getStore();
        if (!s.has(pk)) s.set(pk, new Map());
        s.get(pk)!.set(sk, { ...item });
      }
    }
  }
  return {};
}

// ── Mock client object ──────────────────────────────────

type AnyCommand = GetCommand | PutCommand | DeleteCommand | QueryCommand | BatchWriteCommand;

export function createMockDynamoDBClient() {
  return {
    send(command: AnyCommand): Promise<unknown> {
      if (command instanceof GetCommand) return Promise.resolve(handleGet(command));
      if (command instanceof PutCommand) return Promise.resolve(handlePut(command));
      if (command instanceof DeleteCommand) return Promise.resolve(handleDelete(command));
      if (command instanceof QueryCommand) return Promise.resolve(handleQuery(command));
      if (command instanceof BatchWriteCommand) return Promise.resolve(handleBatchWrite(command));

      console.warn("[MockDynamoDB] Unhandled command:", (command as { constructor: { name: string } }).constructor.name);
      return Promise.resolve({});
    },
    destroy() { /* noop */ },
  };
}
