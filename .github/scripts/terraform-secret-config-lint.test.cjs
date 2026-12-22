'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {lintSource, lintTree, topLevelBlocks} = require('./terraform-secret-config-lint.cjs');

const rules = source => lintSource(source, 'x.tf').map(f => `${f.rule} ${f.address}`);

test('secret-named variables and outputs must be ephemeral', () => {
  assert.deepEqual(rules(`
variable "cloudflare_api_token" {
  type      = string
  sensitive = true
}
variable "youtube_api_key" {
  type      = string
  ephemeral = true
}
variable "token_id" { type = string }
output "db_password" { value = var.x }
output "secret_name" { value = var.x }
`), ['secret-variable variable.cloudflare_api_token', 'secret-output output.db_password']);
});

test('secret data sources and generated secrets are blocked', () => {
  assert.deepEqual(rules(`
data "aws_ssm_parameter" "db" { name = "/videoq/db" }
data "aws_iam_policy_document" "ok" {}
resource "random_password" "p" { length = 32 }
resource "random_id" "ok" { byte_length = 4 }
`), ['secret-data-source data.aws_ssm_parameter.db', 'secret-resource resource.random_password.p']);
});

test('non-write-only secret arguments are blocked, write-only ones pass', () => {
  assert.deepEqual(rules(`
resource "aws_ssm_parameter" "wo" {
  name             = "/a"
  type             = "SecureString"
  value_wo         = jsonencode({ A = "REPLACE_ME" })
  value_wo_version = 1
}
resource "aws_ssm_parameter" "plain" {
  name  = "/b"
  value = "x"
}
resource "cloudflare_secrets_store_secret" "s" {
  name  = "k"
  value = var.k
}
`), ['secret-argument resource.aws_ssm_parameter.plain', 'secret-argument resource.cloudflare_secrets_store_secret.s']);
});

test('nested blocks, strings and comments do not confuse the parser', () => {
  const source = `
# variable "fake_password" {}
resource "aws_ssm_parameter" "nested" {
  name = "/c # not a comment { }"
  tags = {
    value = "nested, not the argument"
  }
  /* value = "commented" */
  value_wo = "x"
}
`;
  assert.deepEqual(rules(source), []);
  assert.equal(topLevelBlocks(source).length, 1);
});

test('findings never contain values', () => {
  const [finding] = lintSource('resource "aws_ssm_parameter" "p" {\n  value = "SUPER-SECRET-VALUE"\n}\n', 'x.tf');
  assert.equal(finding.line, 1);
  assert.doesNotMatch(JSON.stringify(finding), /SUPER-SECRET-VALUE/);
});

test('repository Terraform configuration passes', () => {
  assert.deepEqual(lintTree(path.join(__dirname, '..', '..', 'infra')), []);
});
