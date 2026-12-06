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
for role in aiplatform.user datastore.user cloudtasks.enqueuer healthcare.fhirResourceEditor secretmanager.secretAccessor; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$SA" --role="roles/$role" --condition=None >/dev/null
done
# Voice notes: object access on the recap bucket only, not every bucket in the project (Cloud Run keeps deploy sources in one).
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$SA" --role=roles/storage.objectAdmin >/dev/null
# Cloud Tasks mints OIDC tokens as this SA, and signed audio URLs need signBlob: grant both on the SA itself only.
# Never project-wide: that would let the app act as any service account in the project.
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountUser >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator >/dev/null

# Source deploys build as the default compute SA: give it only the build role, not the Editor it gets by default.
NUM=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
CSA=$NUM-compute@developer.gserviceaccount.com
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$CSA" --role=roles/run.builder --condition=None >/dev/null
gcloud projects remove-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$CSA" --role=roles/editor --condition=None >/dev/null 2>&1 || true

# Spending guard: email at 50/90/100% of a monthly budget. Set BUDGET (e.g. 1000INR) to create one.
[ -n "${BUDGET:-}" ] && [ -n "${BILLING_ACCOUNT:-}" ] && { gcloud services enable billingbudgets.googleapis.com
  gcloud billing budgets create --billing-account="$BILLING_ACCOUNT" --display-name="$PROJECT_ID monthly" --budget-amount="$BUDGET" \
    --filter-projects="projects/$PROJECT_ID" --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0 --billing-project="$PROJECT_ID"; }

echo "Done. SA=$SA BUCKET=$BUCKET REGION=$REGION"
