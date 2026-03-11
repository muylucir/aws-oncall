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

interface CallEngineerEvent extends WorkflowState {
  taskToken: string;
}

export const handler = async (event: CallEngineerEvent): Promise<void> => {
  const { taskToken, ...state } = event;
  const engineer = state.engineer!;
  const callLog = state.callLog!;
  const attemptNumber = (state.retryState?.retryCount ?? 0) + 1;
  const calledAt = new Date().toISOString();

  console.log(`Call attempt ${attemptNumber} to ${engineer.engineerName}`);

  // Connect API failure → throw → SF catches as task failure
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
        taskToken,
      },
    }),
  );
  const contactId = response.ContactId ?? '';

  const callAttempt: CallAttempt = {
    engineerName: engineer.engineerName,
    phoneNumber: engineer.phoneNumber,
    attempt: attemptNumber,
    status: 'initiated',
    connectContactId: contactId,
    calledAt,
    duration: 0,
  };

  await appendCallAttempt(callLog.pk, callLog.sk, callAttempt);

  // Normal return — SF stays in WAIT_FOR_TASK_TOKEN until callback or heartbeat timeout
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
