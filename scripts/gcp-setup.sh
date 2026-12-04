#!/usr/bin/env bash
# One-time GCP provisioning for Haal. Usage: PROJECT_ID=haal-xyz BILLING_ACCOUNT=XXXX-XXXX-XXXX scripts/gcp-setup.sh
# Safe to re-run: "already exists" errors are ignored.
set -euo pipefail
: "${PROJECT_ID:?set PROJECT_ID}"
REGION=${REGION:-asia-south1}
SA=haal-run@${PROJECT_ID}.iam.gserviceaccount.com
BUCKET=${PROJECT_ID}-recaps
ok() { "$@" 2>&1 | grep -v -i "already exists" || true; }

gcloud projects describe "$PROJECT_ID" >/dev/null 2>&1 || gcloud projects create "$PROJECT_ID" --name=Haal
[ -n "${BILLING_ACCOUNT:-}" ] && gcloud billing projects link "$PROJECT_ID" --billing-account="$BILLING_ACCOUNT"
gcloud config set project "$PROJECT_ID"

gcloud services enable aiplatform.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com storage.googleapis.com cloudtasks.googleapis.com healthcare.googleapis.com secretmanager.googleapis.com iamcredentials.googleapis.com

ok gcloud firestore databases create --location="$REGION" --type=firestore-native
ok gcloud storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access
ok gcloud tasks queues create haal-reminders --location="$REGION"
ok gcloud healthcare datasets create haal --location="$REGION"
ok gcloud healthcare fhir-stores create haal-fhir --dataset=haal --location="$REGION" --version=R4

ok gcloud iam service-accounts create haal-run --display-name="Haal Cloud Run"
for role in aiplatform.user datastore.user storage.objectAdmin cloudtasks.enqueuer healthcare.fhirResourceEditor secretmanager.secretAccessor iam.serviceAccountTokenCreator; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role="roles/$role" --condition=None >/dev/null
done
# Cloud Tasks mints OIDC tokens as this SA, so the SA must be allowed to act as itself.
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountUser >/dev/null

echo "Done. SA=$SA BUCKET=$BUCKET REGION=$REGION"
