#!/usr/bin/env bash
# Create (or reconnect to) the Postgres database on AWS RDS.
#
#   bash infra/rds-setup.sh                        allow your current IP
#   bash infra/rds-setup.sh --allow-any-address    also allow hosts like Vercel
#   bash infra/rds-setup.sh --close-any-address    undo that
#
# THIS CREATES BILLABLE AWS RESOURCES. Run it only when your team is ready, and see
# the README for how to delete them. Running it again just allows your current IP.
set -euo pipefail

REGION="${AWS_REGION:-us-east-1}"
DB_ID="${DB_ID:-minutes-field-db}"
SG_NAME="${DB_ID}-access"
ANY="${1:-}"
case "$ANY" in
  '' | --allow-any-address | --close-any-address) ;;
  *) echo "Unknown option: $ANY"; exit 1 ;;
esac
cd "$(dirname "$0")/.."

aws_() { aws --region "$REGION" --output text "$@"; }

ACCOUNT=$(aws_ sts get-caller-identity --query Account)
MY_IP=$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')

EXISTS=no
if aws_ rds describe-db-instances --db-instance-identifier "$DB_ID" >/dev/null 2>&1; then
  EXISTS=yes
fi

echo "AWS account : $ACCOUNT"
echo "Region      : $REGION"
echo "Database    : $DB_ID ($([ "$EXISTS" = yes ] && echo 'already exists' || echo 'will be created'))"
echo "Settings    : Postgres, db.t4g.micro, 20 GB encrypted, single zone"
case "$ANY" in
  --allow-any-address) echo "Access      : port 5432 from ANY address (password and encryption still required)" ;;
  --close-any-address) echo "Access      : port 5432 from $MY_IP; removing access from any address" ;;
  *) echo "Access      : adds $MY_IP to port 5432" ;;
esac
echo
read -r -p "RDS can cost money. Type 'yes' to continue: " answer
[ "$answer" = "yes" ] || { echo "Nothing changed."; exit 1; }

if [ "$EXISTS" = no ] && [ -f .env ] && grep -q '^DATABASE_URL=' .env; then
  echo ".env already has a DATABASE_URL. Move it aside first so it isn't overwritten."
  exit 1
fi

VPC=$(aws_ ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId')
[ "$VPC" != "None" ] || { echo "No default VPC in $REGION."; exit 1; }

SG=$(aws_ ec2 describe-security-groups \
  --filters "Name=group-name,Values=$SG_NAME" "Name=vpc-id,Values=$VPC" \
  --query 'SecurityGroups[0].GroupId')
if [ "$SG" = "None" ]; then
  SG=$(aws_ ec2 create-security-group --group-name "$SG_NAME" --vpc-id "$VPC" \
    --description "Minutes Field database access" --query GroupId)
fi

if ! out=$(aws_ ec2 authorize-security-group-ingress --group-id "$SG" \
  --protocol tcp --port 5432 --cidr "$MY_IP/32" 2>&1); then
  grep -q 'InvalidPermission.Duplicate' <<<"$out" || { echo "$out"; exit 1; }
fi

if [ "$ANY" = --allow-any-address ]; then
  if ! out=$(aws_ ec2 authorize-security-group-ingress --group-id "$SG" \
    --protocol tcp --port 5432 --cidr 0.0.0.0/0 2>&1); then
    grep -q 'InvalidPermission.Duplicate' <<<"$out" || { echo "$out"; exit 1; }
  fi
elif [ "$ANY" = --close-any-address ]; then
  aws_ ec2 revoke-security-group-ingress --group-id "$SG" \
    --protocol tcp --port 5432 --cidr 0.0.0.0/0 >/dev/null
fi

if [ "$EXISTS" = no ]; then
  SECRET=$(mktemp)
  trap 'rm -f "$SECRET"' EXIT
  PASSWORD=$(openssl rand -hex 24)
  printf '%s' "$PASSWORD" >"$SECRET"

  aws_ rds create-db-instance \
    --db-instance-identifier "$DB_ID" \
    --engine postgres \
    --db-instance-class db.t4g.micro \
    --allocated-storage 20 \
    --storage-type gp3 \
    --storage-encrypted \
    --db-name minutes \
    --master-username minutes \
    --master-user-password "file://$SECRET" \
    --vpc-security-group-ids "$SG" \
    --publicly-accessible \
    --no-multi-az \
    --backup-retention-period 1 \
    --deletion-protection >/dev/null

  # Save the password straight away, so it isn't lost if the wait is interrupted.
  umask 077
  printf 'DB_PASSWORD_FOR_%s=%s\n' "$(tr '-' '_' <<<"$DB_ID")" "$PASSWORD" >>.env
  echo "Creating the database. This usually takes 5–10 minutes…"
fi

aws_ rds wait db-instance-available --db-instance-identifier "$DB_ID"
HOST=$(aws_ rds describe-db-instances --db-instance-identifier "$DB_ID" \
  --query 'DBInstances[0].Endpoint.Address')

curl -fsS -o infra/global-bundle.pem \
  https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem

# Also finishes the job if an earlier run was interrupted while waiting.
SAVED=$(sed -n "s/^DB_PASSWORD_FOR_$(tr '-' '_' <<<"$DB_ID")=//p" .env 2>/dev/null | tail -1)
if [ -n "$SAVED" ] && ! grep -q '^DATABASE_URL=' .env; then
  {
    echo "DATABASE_URL=postgres://minutes:$SAVED@$HOST:5432/minutes"
    echo "DATABASE_CA=infra/global-bundle.pem"
  } >>.env
  chmod 600 .env
fi

echo
echo "Your current IP can reach $HOST."
if grep -q '^DATABASE_URL=' .env 2>/dev/null; then
  echo "Connection details are in .env (keep it private; git ignores it)."
  echo "First time only: npm run db:setup"
else
  echo "Copy the DATABASE_URL and DATABASE_CA lines from a teammate's .env into yours."
fi
