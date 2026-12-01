package com.example.demo;

import org.springframework.stereotype.Service;

@Service
public class OrderService {

  private final OrderRepository orderRepository;

  public OrderService(OrderRepository orderRepository) {
    this.orderRepository = orderRepository;
  }

  public Order createOrder(String customer, String product) {
    return orderRepository.save(new Order(0, customer, product));
  }
}
