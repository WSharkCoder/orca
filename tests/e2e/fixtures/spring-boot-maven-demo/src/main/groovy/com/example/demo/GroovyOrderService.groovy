package com.example.demo

import org.springframework.beans.factory.annotation.Autowired
import org.springframework.stereotype.Service

@Service
class GroovyOrderService {

  @Autowired
  OrderRepository orderRepository

  Order createOrder(String customer, String product) {
    orderRepository.save(new Order(0, customer, product))
  }
}
