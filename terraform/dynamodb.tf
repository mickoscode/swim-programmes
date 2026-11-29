# The only copy of every account, club and swim programme: protected against accidents (point-in-time recovery,
# deletion protection, prevent_destroy). The key layout is described at the top of api/repo.js.
#
# Provisioned capacity (rather than on demand) keeps a small site inside DynamoDB's always-free 25 read and 25
# write units (table plus index), and puts a hard ceiling on what a flood of requests can cost.
resource "aws_dynamodb_table" "main" {
  name           = "${local.name}-main"
  billing_mode   = "PROVISIONED"
  read_capacity  = local.config.dynamodb_read_capacity
  write_capacity = local.config.dynamodb_write_capacity
  hash_key       = "PK"
  range_key      = "SK"

  attribute {
    name = "PK"
    type = "S"
  }

  attribute {
    name = "SK"
    type = "S"
  }

  attribute {
    name = "gsi1pk"
    type = "S"
  }

  attribute {
    name = "gsi1sk"
    type = "S"
  }

  global_secondary_index {
    name            = "gsi1"
    projection_type = "ALL"
    read_capacity   = 5
    write_capacity  = 5

    key_schema {
      attribute_name = "gsi1pk"
      key_type       = "HASH"
    }

    key_schema {
      attribute_name = "gsi1sk"
      key_type       = "RANGE"
    }
  }

  # Sessions and rate counters expire by themselves.
  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  # Billed per GB stored: a fraction of a cent a month at this size.
  point_in_time_recovery {
    enabled = true
  }

  deletion_protection_enabled = true

  lifecycle {
    prevent_destroy = true
  }
}
