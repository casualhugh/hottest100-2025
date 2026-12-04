// Regenerate the uploadable CloudFormation template after changing bootstrap.sh.
import { readFile, writeFile } from 'node:fs/promises';
const ref = name => ({ Ref: name });
const attr = (name, field) => ({ 'Fn::GetAtt': [name, field] });
const tags = [{ Key: 'Project', Value: 'hottest100game' }];
const template = {
  AWSTemplateFormatVersion: '2010-09-09',
  Description: 'Hottest 100: Amazon Linux 2023 ARM64, small EC2, encrypted disk, restricted SSH. No backups or S3.',
  Parameters: {
    KeyName: { Type: 'AWS::EC2::KeyPair::KeyName', Default: 'hottest100-admin', Description: 'Existing SSH key pair in this region' },
    HomeIp: { Type: 'String', Description: 'One public IPv4 address permitted to SSH (without /32)', AllowedPattern: '^(?:(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])$' },
    InstanceType: { Type: 'String', Default: 't4g.nano', AllowedValues: ['t4g.nano', 't4g.micro', 't4g.small'] },
    SmtpPort: { Type: 'Number', Default: 465, AllowedValues: [465, 587], Description: 'Outbound SMTP port; must match PocketBase email settings (465 for implicit TLS, 587 for STARTTLS)' },
    Ami: { Type: 'AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>', Default: '/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64', Description: 'Official Amazon Linux 2023 ARM64 AMI' }
  },
  Resources: {
    Vpc: { Type: 'AWS::EC2::VPC', Properties: { CidrBlock: '10.100.0.0/16', EnableDnsSupport: true, EnableDnsHostnames: true, Tags: tags } },
    Gateway: { Type: 'AWS::EC2::InternetGateway', Properties: { Tags: tags } },
    GatewayAttachment: { Type: 'AWS::EC2::VPCGatewayAttachment', Properties: { VpcId: ref('Vpc'), InternetGatewayId: ref('Gateway') } },
    Subnet: { Type: 'AWS::EC2::Subnet', Properties: { VpcId: ref('Vpc'), CidrBlock: '10.100.1.0/24', AvailabilityZone: { 'Fn::Select': [0, { 'Fn::GetAZs': '' }] }, MapPublicIpOnLaunch: false, Tags: tags } },
    Routes: { Type: 'AWS::EC2::RouteTable', Properties: { VpcId: ref('Vpc'), Tags: tags } },
    InternetRoute: { Type: 'AWS::EC2::Route', DependsOn: 'GatewayAttachment', Properties: { RouteTableId: ref('Routes'), DestinationCidrBlock: '0.0.0.0/0', GatewayId: ref('Gateway') } },
    SubnetRoutes: { Type: 'AWS::EC2::SubnetRouteTableAssociation', Properties: { SubnetId: ref('Subnet'), RouteTableId: ref('Routes') } },
    SecurityGroup: { Type: 'AWS::EC2::SecurityGroup', Properties: {
      GroupDescription: 'Public HTTP/HTTPS; SSH from one home IP only', VpcId: ref('Vpc'), Tags: tags,
      SecurityGroupIngress: [
        { IpProtocol: 'tcp', FromPort: 22, ToPort: 22, CidrIp: { 'Fn::Join': ['', [ref('HomeIp'), '/32']] }, Description: 'Home SSH - update this stack parameter when your IP changes' },
        { IpProtocol: 'tcp', FromPort: 80, ToPort: 80, CidrIp: '0.0.0.0/0', Description: 'ACME certificate validation and HTTPS redirects' },
        { IpProtocol: 'tcp', FromPort: 443, ToPort: 443, CidrIp: '0.0.0.0/0', Description: 'Public game API' }
      ],
      SecurityGroupEgress: [
        { IpProtocol: 'tcp', FromPort: 80, ToPort: 80, CidrIp: '0.0.0.0/0', Description: 'OS package repositories' },
        { IpProtocol: 'tcp', FromPort: 443, ToPort: 443, CidrIp: '0.0.0.0/0', Description: 'Updates, OAuth, ABC metadata and ACME' },
        { IpProtocol: 'tcp', FromPort: ref('SmtpPort'), ToPort: ref('SmtpPort'), CidrIp: '0.0.0.0/0', Description: 'Transactional SMTP email relay' }
      ]
    } },
    Instance: { Type: 'AWS::EC2::Instance', DependsOn: ['InternetRoute', 'SubnetRoutes'], Properties: {
      ImageId: ref('Ami'), InstanceType: ref('InstanceType'), KeyName: ref('KeyName'), SubnetId: ref('Subnet'), SecurityGroupIds: [ref('SecurityGroup')],
      CreditSpecification: { CPUCredits: 'standard' },
      MetadataOptions: { HttpTokens: 'required', HttpPutResponseHopLimit: 1, HttpEndpoint: 'enabled', HttpProtocolIpv6: 'disabled', InstanceMetadataTags: 'disabled' },
      BlockDeviceMappings: [{ DeviceName: '/dev/xvda', Ebs: { VolumeSize: 8, VolumeType: 'gp3', Encrypted: true, DeleteOnTermination: true } }],
      DisableApiTermination: true,
      Tags: [...tags, { Key: 'Name', Value: 'hottest100-api' }],
      UserData: { 'Fn::Base64': (await readFile(new URL('./bootstrap.sh', import.meta.url), 'utf8')).replace(/\r\n/g, '\n') }
    } },
    ElasticIp: { Type: 'AWS::EC2::EIP', DependsOn: 'GatewayAttachment', Properties: { Domain: 'vpc', Tags: tags } },
    IpAssociation: { Type: 'AWS::EC2::EIPAssociation', Properties: { AllocationId: attr('ElasticIp', 'AllocationId'), InstanceId: ref('Instance') } }
  },
  Outputs: {
    PublicIp: { Value: ref('ElasticIp'), Description: 'Route 53 A record for api.hottest100game.com' },
    InstanceId: { Value: ref('Instance') },
    SecurityGroupId: { Value: ref('SecurityGroup') },
    SshCommand: { Value: { 'Fn::Join': ['', ['ssh -i hottest100-admin.pem ec2-user@', ref('ElasticIp')]] } }
  }
};
await writeFile(new URL('./ec2.cloudformation.json', import.meta.url), JSON.stringify(template, null, 2) + '\n');
console.log('Wrote deployment/ec2.cloudformation.json (no AWS resources created).');
