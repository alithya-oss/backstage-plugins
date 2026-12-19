# D2 diagrams

The diagrams show the same model as the [LikeC4 views](../c4/index.md).

## System context

A diagram written in a fence:

```d2
direction: right
developer: Developer {
  shape: person
}
visitor: Reader {
  shape: person
}
ci: CI pipeline
portal: Developer portal
storage: Object storage {
  shape: cylinder
}
developer -> ci: pushes docs and model
ci -> storage: publishes the site
portal -> storage: reads the site
visitor -> portal: opens a docs page
```

## Developer portal containers

A diagram kept in its own file:

![Developer portal containers](portal.d2)

## TechDocs reader

![TechDocs reader](reader.d2)
