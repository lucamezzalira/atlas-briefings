resource "aws_dynamodb_table" "catalogue" {
  name         = "${var.name_prefix}-catalogue"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }

  point_in_time_recovery {
    enabled = true
  }
}

resource "aws_dynamodb_table_item" "catalogue" {
  for_each   = local.catalogue_items
  table_name = aws_dynamodb_table.catalogue.name
  hash_key   = aws_dynamodb_table.catalogue.hash_key

  item = jsonencode({
    id        = { S = each.value.id }
    name      = { S = each.value.name }
    country   = { S = each.value.country }
    tripType  = { S = each.value.tripType }
    priceFrom = { N = tostring(each.value.priceFrom) }
    nights    = { N = tostring(each.value.nights) }
    summary   = { S = each.value.summary }
    art       = { S = each.value.art }
  })
}
