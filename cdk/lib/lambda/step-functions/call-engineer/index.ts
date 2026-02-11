import {
  ConnectClient,
  StartOutboundVoiceContactCommand,
} from '@aws-sdk/client-connect';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { CallAttempt, WorkflowState } from '../shared/types';

const connectClient = new ConnectClient({});
const ddbClient = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const CONNECT_INSTANCE_ID = process.env.CONNECT_INSTANCE_ID!;
const CONTACT_FLOW_ID = process.env.CONTACT_FLOW_ID!;
const SOURCE_PHONE_NUMBER = process.env.SOURCE_PHONE_NUMBER!;
const CALL_LOGS_TABLE_NAME = process.env.CALL_LOGS_TABLE_NAME!;

export const handler = async (state: WorkflowState): Promise<WorkflowState> => {
  const engineer = state.engineer!;
  const callLog = state.callLog!;
  const attemptNumber = (state.retryState?.retryCount ?? 0) + 1;
  const calledAt = new Date().toISOString();

  console.log(`Call attempt ${attemptNumber} to ${engineer.engineerName}`);

  let contactId = '';
  let acknowledged = false;
  let errorMessage = '';

  // Only catch the Connect API call — DynamoDB writes must not trigger a duplicate append
  try {
    const response = await connectClient.send(
      new StartOutboundVoiceContactCommand({
        InstanceId: CONNECT_INSTANCE_ID,
        ContactFlowId: CONTACT_FLOW_ID,
        DestinationPhoneNumber: engineer.phoneNumber,
        SourcePhoneNumber: SOURCE_PHONE_NUMBER,
        Attributes: {
          alertTitle: state.alert.alertName,
          monitorName: state.alert.alertName,
          alertStatus: state.alert.alertStatus,
          alertSource: state.alert.alertSource,
        },
      }),
    );
    contactId = response.ContactId ?? '';
    acknowledged = true;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : String(err);
    console.error(`Call attempt ${attemptNumber} failed:`, errorMessage, err);
  }

  const callAttempt: CallAttempt = {
    engineerName: engineer.engineerName,
    phoneNumber: engineer.phoneNumber,
    attempt: attemptNumber,
    status: acknowledged ? 'acknowledged' : 'failed',
    connectContactId: contactId,
    calledAt,
    duration: 0,
    ...(errorMessage ? { errorMessage } : {}),
  };

  await appendCallAttempt(callLog.pk, callLog.sk, callAttempt);
  if (acknowledged) {
    await updateCallLogStatus(callLog.pk, callLog.sk, 'acknowledged');
  }

  return {
    ...state,
    callResult: { acknowledged, contactId },
    ...(errorMessage ? { error: errorMessage } : {}),
  };
};

async function appendCallAttempt(
  pk: string,
  sk: string,
  attempt: CallAttempt,
): Promise<void> {
  await ddbClient.send(
    new UpdateCommand({
      TableName: CALL_LOGS_TABLE_NAME,
      Key: { PK: pk, SK: sk },
      UpdateExpression: 'SET callAttempts = list_append(callAttempts, :attempt) ADD totalAttempts :one',
      ExpressionAttributeValues: {
        ':attempt': [attempt],
        ':one': 1,
      },
    }),
  );
}

async function updateCallLogStatus(
  pk: string,
  sk: string,
  status: string,
): Promise<void> {
  const timestamp = new Date().toISOString();
  await ddbClient.send(
    new UpdateCommand({
      TableName: CALL_LOGS_TABLE_NAME,
      Key: { PK: pk, SK: sk },
      UpdateExpression: 'SET #s = :status, GSI2PK = :gsi2pk, updatedAt = :ts',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: {
        ':status': status,
        ':gsi2pk': `STATUS#${status}`,
        ':ts': timestamp,
      },
    }),
  );
}
