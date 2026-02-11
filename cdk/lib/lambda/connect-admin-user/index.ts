import {
  ConnectClient,
  CreateUserCommand,
  ListUsersCommand,
  DeleteUserCommand,
  ListSecurityProfilesCommand,
  ListRoutingProfilesCommand,
} from '@aws-sdk/client-connect';

const client = new ConnectClient({});

interface Event {
  RequestType: 'Create' | 'Update' | 'Delete';
  ResourceProperties: {
    InstanceId: string;
    Username: string;
    Password: string;
    FirstName: string;
    LastName: string;
  };
}

export const handler = async (event: Event) => {
  const { InstanceId, Username, Password, FirstName, LastName } =
    event.ResourceProperties;

  console.log(`RequestType: ${event.RequestType}, InstanceId: ${InstanceId}`);

  if (event.RequestType === 'Delete') {
    try {
      const users = await client.send(
        new ListUsersCommand({ InstanceId }),
      );
      const target = users.UserSummaryList?.find((u) => u.Username === Username);
      if (target?.Id) {
        await client.send(new DeleteUserCommand({ InstanceId, UserId: target.Id }));
        console.log(`Deleted user ${Username} (${target.Id})`);
      }
    } catch (e) {
      console.log('Delete: user cleanup skipped (best-effort)', e);
    }
    return { PhysicalResourceId: `connect-admin-${InstanceId}-${Username}` };
  }

  // Create or Update → (re)create the admin user
  // 1. Find the "Admin" security profile
  const secProfiles = await client.send(
    new ListSecurityProfilesCommand({ InstanceId }),
  );
  const adminProfile = secProfiles.SecurityProfileSummaryList?.find(
    (p) => p.Name === 'Admin',
  );
  if (!adminProfile?.Id) {
    throw new Error('Admin security profile not found');
  }

  // 2. Find the default routing profile
  const routingProfiles = await client.send(
    new ListRoutingProfilesCommand({ InstanceId }),
  );
  const defaultRouting = routingProfiles.RoutingProfileSummaryList?.[0];
  if (!defaultRouting?.Id) {
    throw new Error('Default routing profile not found');
  }

  // 3. Create the admin user
  const result = await client.send(
    new CreateUserCommand({
      InstanceId,
      Username,
      Password,
      IdentityInfo: {
        FirstName: FirstName || 'Admin',
        LastName: LastName || 'User',
      },
      PhoneConfig: {
        PhoneType: 'SOFT_PHONE',
        AutoAccept: false,
        AfterContactWorkTimeLimit: 0,
      },
      SecurityProfileIds: [adminProfile.Id],
      RoutingProfileId: defaultRouting.Id,
    }),
  );

  console.log('Admin user created:', result.UserId);

  return {
    PhysicalResourceId: `connect-admin-${InstanceId}-${Username}`,
    Data: { UserId: result.UserId },
  };
};
