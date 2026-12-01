package com.example.demo;

import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Repository;

@Repository
public class InMemoryOrderRepository implements OrderRepository {

  private final AtomicLong sequence = new AtomicLong();

  @Override
  public Order save(Order order) {
    return new Order(sequence.incrementAndGet(), order.customer(), order.product());
  }
}
