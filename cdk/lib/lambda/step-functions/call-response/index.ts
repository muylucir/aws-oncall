import {
  SFNClient,
  SendTaskSuccessCommand,
} from '@aws-sdk/client-sfn';

const sfnClient = new SFNClient({});

type CallResult = 'acknowledged' | 'escalated' | 'no_response';

interface ConnectLambdaEvent {
  Details: {
    ContactData: {
      ContactId: string;
      Attributes: Record<string, string>;
    };
    Parameters: {
      callResult: CallResult;
    };
  };
}

interface ConnectLambdaResponse {
  acknowledged: string;
  contactId: string;
  callResult: string;
}

export const handler = async (event: ConnectLambdaEvent): Promise<ConnectLambdaResponse> => {
  const { ContactData, Parameters } = event.Details;
  const taskToken = ContactData.Attributes.taskToken;
  const contactId = ContactData.ContactId;
  const callResult = Parameters.callResult;

  console.log(`Call response: callResult=${callResult}, contactId=${contactId}`);

  if (!taskToken) {
    console.error('No taskToken found in contact attributes');
    return { acknowledged: 'false', contactId, callResult };
  }

  const acknowledged = callResult === 'acknowledged';

  await sfnClient.send(
    new SendTaskSuccessCommand({
      taskToken,
      output: JSON.stringify({ acknowledged, contactId }),
    }),
  );

  return {
    acknowledged: String(acknowledged),
    contactId,
    callResult,
  };
};
